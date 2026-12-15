import { randomUUID } from "node:crypto";
import { In, LessThanOrEqual, MoreThan, type EntityManager } from "typeorm";
import type { DraftLeaseGuard } from "../domain/draft-lease.js";
import { measureStorageGrowth } from "../domain/storage-growth.js";
import {
  uploadDefaults,
  validateUploadManifest,
} from "../domain/upload-manifest.js";
import { PostgresDraftLeases } from "./postgres-draft-leases.js";
import {
  fileReferences,
  uploadBlobPins,
  uploadSessions,
  verifiedBlobs,
} from "./upload-schema.js";

interface UploadActor {
  accountId: string;
  tokenId: string;
}

interface UploadAdmissionPorts {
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
    const validated = validateUploadManifest(manifest);
    if (validated.status === "invalid-manifest")
      return Promise.resolve(validated);
    const { files } = validated;
    return this.database.transaction(async (manager) => {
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
      return leases.withActiveWriter(
        siteId,
        actor.tokenId,
        guard,
        (transaction, id) => this.ports.authorize(transaction, actor, id),
        async (transaction, now, renew) => {
          const { accountId, tokenId } = actor;
          const entries = await transaction
            .getRepository(fileReferences)
            .findBy({ accountId });
          const draft = entries.filter(
            ({ snapshotId }) => snapshotId === guard.draftId,
          );
          const paths = new Set([...draft, ...files].map(({ path }) => path));
          if (
            paths.size > uploadDefaults.draftFiles &&
            paths.size > draft.length
          )
            return {
              status: "draft-file-limit",
              limit: uploadDefaults.draftFiles,
            } as const;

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

          const referenceCounts = new Map<
            string,
            { account: number; site: number }
          >();
          for (const entry of entries) {
            const counts = referenceCounts.get(entry.blobId) ?? {
              account: 0,
              site: 0,
            };
            counts.account++;
            if (entry.siteId === siteId) counts.site++;
            referenceCounts.set(entry.blobId, counts);
          }
          const storedBlobs = await blobs.findBy({
            accountId,
            id: In([...referenceCounts.keys()]),
          });
          if (storedBlobs.length !== referenceCounts.size)
            throw new Error(
              "Account file references contain an unavailable blob.",
            );
          const references = new Map<
            string,
            { size: number; account: number; site: number }
          >();
          const hashes = new Map<string, string>();
          let accountUsed = 0;
          let siteUsed = 0;
          for (const blob of storedBlobs) {
            const counts = referenceCounts.get(blob.id)!;
            references.set(blob.sha256, { size: blob.size, ...counts });
            hashes.set(blob.id, blob.sha256);
            accountUsed += blob.size;
            if (counts.site) siteUsed += blob.size;
          }
          const replaced = new Map(
            draft.map(({ path, blobId }) => {
              const hash = hashes.get(blobId);
              if (!hash)
                throw new Error("Draft references an unavailable blob.");
              return [path, hash] as const;
            }),
          );
          const growth = measureStorageGrowth(files, replaced, references);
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
            now.getTime() + uploadDefaults.processingSeconds * 1000,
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
}

export async function pruneExpiredUploads(manager: EntityManager, now: Date) {
  await manager
    .getRepository(uploadSessions)
    .delete({ expiresAt: LessThanOrEqual(now) });
}
