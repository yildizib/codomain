import { randomUUID } from "node:crypto";
import { In, LessThanOrEqual, MoreThan, type EntityManager } from "typeorm";
import type { DraftLeaseGuard } from "../domain/draft-lease.js";
import {
  uploadDefaults,
  validateUploadManifest,
} from "../domain/upload-manifest.js";
import { PostgresDraftLeases } from "./postgres-draft-leases.js";
import {
  uploadBlobPins,
  uploadSessions,
  verifiedBlobs,
} from "./upload-schema.js";
import { quoteUploadStorage } from "./upload-storage-quote.js";
import type { readUploadPolicy } from "./upload-policy.js";

export interface UploadActor {
  accountId: string;
  tokenId: string;
}

export interface UploadAdmissionPorts {
  readPolicy?: typeof readUploadPolicy;
  lockCapacity(
    manager: EntityManager,
    accountId: string,
    siteId: string,
  ): Promise<{
    accountBytes: number;
    siteBytes: number | null;
  }>;
  authorize(
    manager: EntityManager,
    actor: UploadActor,
    siteId: string,
  ): Promise<boolean>;
}

export class PostgresUploadAdmission {
  constructor(
    private readonly database: EntityManager,
    private readonly inactivitySeconds: number,
    private readonly ports: UploadAdmissionPorts,
    private readonly clock = () => new Date(),
  ) {}

  admit(
    actor: UploadActor,
    siteId: string,
    guard: DraftLeaseGuard,
    manifest: unknown[],
  ) {
    return this.database.transaction(async (manager) => {
      const policy =
        (await this.ports.readPolicy?.(manager, actor.accountId)) ??
        uploadDefaults;
      const validated = validateUploadManifest(manifest, undefined, policy);
      if (validated.status === "invalid-manifest") return validated;
      const { files } = validated;
      const limits = await this.ports.lockCapacity(
        manager,
        actor.accountId,
        siteId,
      );
      const leases = new PostgresDraftLeases(
        manager,
        this.inactivitySeconds,
        this.clock,
      );
      return leases.withDraftWrite(
        siteId,
        actor.tokenId,
        guard,
        (transaction, id) => this.ports.authorize(transaction, actor, id),
        async (transaction, now, renew) => {
          const { accountId, tokenId } = actor;
          const byHash = new Map(files.map((file) => [file.sha256, file]));
          const blobs = transaction.getRepository(verifiedBlobs);
          const verified = await blobs.findBy({
            accountId,
            sha256: In([...byHash.keys()]),
          });
          const known = new Map(verified.map((blob) => [blob.sha256, blob]));
          const badSizes = files.flatMap((file, index) => {
            const stored = known.get(file.sha256);
            return stored && stored.size !== file.size
              ? [
                  {
                    index,
                    path: file.path,
                    code: "hash-size-mismatch",
                    remedy:
                      "Check the file bytes, size and digest before retrying.",
                  },
                ]
              : [];
          });
          if (badSizes.length)
            return {
              status: "invalid-manifest",
              violations: badSizes,
            } as const;

          const { growth, accountUsed, siteUsed, beforeCount, afterCount } =
            await quoteUploadStorage(
              transaction,
              { accountId, siteId, draftId: guard.draftId },
              files,
            );
          if (
            afterCount > uploadDefaults.draftFiles &&
            afterCount > beforeCount
          )
            return {
              status: "draft-file-limit",
              limit: uploadDefaults.draftFiles,
            } as const;
          const sessions = transaction.getRepository(uploadSessions);
          const pending = await sessions.findBy({
            accountId,
            expiresAt: MoreThan(now),
          });
          if (pending.length >= 5) {
            const earliest = Math.min(
              ...pending.map(({ expiresAt }) => expiresAt.getTime()),
            );
            return {
              status: "upload-limit",
              retryAfter: Math.ceil((earliest - now.getTime()) / 1000),
            } as const;
          }
          const accountReserved = Math.max(0, growth.account);
          const siteReserved = Math.max(0, growth.site);
          const accountPending = pending.reduce(
            (total, entry) => total + entry.accountReserved,
            0,
          );
          const sitePending = pending.reduce(
            (total, entry) =>
              total + (entry.siteId === siteId ? entry.siteReserved : 0),
            0,
          );
          if (
            accountReserved > 0 &&
            accountUsed + accountPending + accountReserved > limits.accountBytes
          )
            return {
              status: "storage-limit",
              scope: "account",
              limit: limits.accountBytes,
            } as const;
          if (
            limits.siteBytes !== null &&
            siteReserved > 0 &&
            siteUsed + sitePending + siteReserved > limits.siteBytes
          )
            return {
              status: "storage-limit",
              scope: "site",
              limit: limits.siteBytes,
            } as const;

          const id = randomUUID();
          const expiresAt = new Date(
            now.getTime() + uploadDefaults.preflightSeconds * 1000,
          );
          const missing = [...byHash.values()].filter(
            ({ sha256 }) => !known.has(sha256),
          );
          await sessions.insert({
            id,
            accountId,
            tokenId,
            siteId,
            files,
            missing,
            draftId: guard.draftId,
            revision: guard.revision,
            leaseId: guard.leaseId,
            workSessionId: guard.workSessionId,
            accountReserved,
            siteReserved,
            expiresAt,
            processingUntil: null,
            processingSeconds: policy.processingSeconds,
            accountLimit: limits.accountBytes,
            siteLimit: limits.siteBytes,
          });
          if (verified.length)
            await transaction
              .getRepository(uploadBlobPins)
              .insert(
                verified.map(({ id: blobId }) => ({ uploadId: id, blobId })),
              );
          await renew();
          return {
            status: "admitted",
            uploadId: id,
            missing,
            expiresAt: expiresAt.toISOString(),
          } as const;
        },
      );
    });
  }

  start(
    actor: UploadActor,
    siteId: string,
    uploadId: string,
    event: "transfer" | "commit-without-transfer",
  ) {
    return this.database.transaction(async (manager) => {
      await this.ports.lockCapacity(manager, actor.accountId, siteId);
      const sessions = manager.getRepository(uploadSessions);
      const identity = { id: uploadId, ...actor, siteId };
      const admitted = await sessions.findOneBy(identity);
      if (!admitted) return { status: "not-found" } as const;
      const leases = new PostgresDraftLeases(
        manager,
        this.inactivitySeconds,
        this.clock,
      );
      const action = await leases.startProcessing(
        {
          siteId,
          tokenId: actor.tokenId,
          guard: admitted,
          operationId: uploadId,
        },
        async (transaction, now) => {
          const expiresAt = new Date(
            now.getTime() +
              (admitted.processingSeconds ?? uploadDefaults.processingSeconds) *
                1000,
          );
          const started = await transaction
            .getRepository(uploadSessions)
            .update(
              { ...identity, expiresAt: MoreThan(now) },
              { expiresAt, processingUntil: expiresAt },
            );
          return started.affected === 1 ? expiresAt : null;
        },
        async (transaction, id) =>
          (await this.ports.authorize(transaction, actor, id)) &&
          (event === "transfer") === admitted.missing.length > 0,
      );
      return action;
    });
  }
  inspect(actor: UploadActor, siteId: string, uploadId: string) {
    return this.database.transaction(async (manager) => {
      const identity = { id: uploadId, ...actor, siteId };
      const upload = await manager
        .getRepository(uploadSessions)
        .findOneBy(identity);
      if (!upload) return { status: "not-found" } as const;
      const leases = new PostgresDraftLeases(
        manager,
        this.inactivitySeconds,
        this.clock,
      );
      return leases.withDraftWrite(
        siteId,
        actor.tokenId,
        upload,
        (transaction, id) => this.ports.authorize(transaction, actor, id),
        async (transaction, now) => {
          const current = await transaction
            .getRepository(uploadSessions)
            .findOneBy({
              ...identity,
              expiresAt: MoreThan(now),
            });
          return current
            ? ({ status: "available", upload: current } as const)
            : ({ status: "not-found" } as const);
        },
        upload.processingUntil ? upload.id : undefined,
      );
    });
  }
}

export async function cancelUploadSession(
  manager: EntityManager,
  actor: UploadActor,
  siteId: string,
  uploadId: string,
  inactivitySeconds: number,
  authorize: (transaction: EntityManager, siteId: string) => Promise<boolean>,
) {
  if (!(await authorize(manager, siteId))) return false;
  const sessions = manager.getRepository(uploadSessions);
  const identity = { ...actor, siteId, id: uploadId };
  const upload = await sessions.findOneBy(identity);
  if (upload) {
    const leases = new PostgresDraftLeases(manager, inactivitySeconds);
    await leases.finishProcessing(
      { siteId, tokenId: actor.tokenId, guard: upload, operationId: uploadId },
      authorize,
    );
    await sessions.delete(identity);
  }
  return true;
}

export async function pruneExpiredUploads(manager: EntityManager, now: Date) {
  await manager
    .getRepository(uploadSessions)
    .delete({ expiresAt: LessThanOrEqual(now) });
}

export function uploadSessionExists(manager: EntityManager, id: string) {
  return manager.getRepository(uploadSessions).existsBy({ id });
}
