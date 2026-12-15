import { randomUUID } from "node:crypto";
import { In, MoreThan, type EntityManager } from "typeorm";
import { uploadDefaults } from "../domain/upload-manifest.js";
import { PostgresDraftLeases } from "./postgres-draft-leases.js";
import type {
  UploadActor,
  UploadAdmissionPorts,
} from "./postgres-upload-admission.js";
import type { PrivateUploadFiles } from "./private-upload-files.js";
import {
  fileReferences,
  uploadSessions,
  verifiedBlobs,
} from "./upload-schema.js";
import { quoteUploadStorage } from "./upload-storage-quote.js";

type CommitRejection =
  "stale" | "storage-limit" | "draft-file-limit" | "hash-mismatch";

class UploadCommitRejected extends Error {
  constructor(readonly code: CommitRejection) {
    super(code);
  }
}

type ObserveCommittedStorage = (
  transaction: EntityManager,
  scope: { accountId: string; siteId: string },
  usage: Awaited<ReturnType<typeof quoteUploadStorage>>,
  limits: { accountBytes: number; siteBytes: number | null },
  now: Date,
) => Promise<void>;
export class PostgresUploadCommit {
  constructor(
    private readonly database: EntityManager,
    private readonly inactivitySeconds: number,
    private readonly ports: UploadAdmissionPorts,
    private readonly files: Pick<PrivateUploadFiles, "installVerified">,
    private readonly observeStorage?: ObserveCommittedStorage,
  ) {}

  finish(
    actor: UploadActor,
    siteId: string,
    uploadId: string,
    verification:
      | "clean"
      | "infected"
      | "invalid-content"
      | "hash-mismatch"
      | "files-missing",
  ) {
    return this.database.transaction(async (manager) => {
      const { accountId, tokenId } = actor;
      await this.ports.lockCapacity(manager, accountId, siteId);
      const sessions = manager.getRepository(uploadSessions);
      const identity = { id: uploadId, ...actor, siteId };
      const upload = await sessions.findOneBy(identity);
      if (!upload?.processingUntil) return { status: "stale" } as const;

      const leases = new PostgresDraftLeases(manager, this.inactivitySeconds);
      const processing = {
        siteId,
        tokenId,
        guard: upload,
        operationId: uploadId,
      };
      const authorize = (transaction: EntityManager, id: string) =>
        this.ports.authorize(transaction, actor, id);
      let failure:
        typeof verification | CommitRejection | "not-found" | "settled" =
        verification;
      if (verification === "clean") {
        try {
          const result = await leases.finishProcessing(
            processing,
            authorize,
            async (transaction) => {
              const now = new Date();
              const fresh = await transaction
                .getRepository(uploadSessions)
                .findOneBy({
                  ...identity,
                  processingUntil: MoreThan(now),
                });
              if (!fresh?.processingUntil)
                throw new UploadCommitRejected("stale");
              const quote = await quoteUploadStorage(
                transaction,
                upload,
                upload.files,
              );
              const reservations = await transaction
                .getRepository(uploadSessions)
                .findBy({
                  accountId,
                  expiresAt: MoreThan(now),
                });
              let accountPending = 0;
              let sitePending = 0;
              for (const reservation of reservations) {
                if (reservation.id === uploadId) continue;
                accountPending += reservation.accountReserved;
                if (reservation.siteId === siteId)
                  sitePending += reservation.siteReserved;
              }
              if (
                (quote.growth.account > 0 &&
                  quote.accountUsed + accountPending + quote.growth.account >
                    upload.accountLimit) ||
                (upload.siteLimit !== null &&
                  quote.growth.site > 0 &&
                  quote.siteUsed + sitePending + quote.growth.site >
                    upload.siteLimit)
              )
                throw new UploadCommitRejected("storage-limit");
              if (
                quote.afterCount > uploadDefaults.draftFiles &&
                quote.afterCount > quote.beforeCount
              )
                throw new UploadCommitRejected("draft-file-limit");

              const manifest = new Map(
                upload.files.map((file) => [file.sha256, file]),
              );
              const store = transaction.getRepository(verifiedBlobs);
              const existing = await store.findBy({
                accountId,
                sha256: In([...manifest.keys()]),
              });
              const known = new Map(
                existing.map((blob) => [blob.sha256, blob]),
              );
              for (const [sha256, file] of manifest) {
                const blob = known.get(sha256);
                if (blob) {
                  if (blob.size !== file.size)
                    throw new UploadCommitRejected("hash-mismatch");
                  continue;
                }
                const stored = {
                  id: randomUUID(),
                  accountId,
                  sha256,
                  size: file.size,
                };
                await this.files.installVerified(uploadId, accountId, sha256);
                await store.insert(stored);
                known.set(sha256, stored);
              }
              await transaction.getRepository(fileReferences).upsert(
                upload.files.map((file) => {
                  const blob = known.get(file.sha256);
                  if (!blob)
                    throw new Error("Verified upload blob was not recorded.");
                  return {
                    snapshotId: upload.draftId,
                    path: file.path,
                    blobId: blob.id,
                    siteId,
                    accountId,
                  };
                }),
                { conflictPaths: ["snapshotId", "path"] },
              );
              await this.observeStorage?.(
                transaction,
                { accountId, siteId },
                quote,
                {
                  accountBytes: upload.accountLimit,
                  siteBytes: upload.siteLimit,
                },
                now,
              );
              if (fresh.processingUntil <= new Date())
                throw new UploadCommitRejected("stale");
              await transaction.getRepository(uploadSessions).delete(identity);
            },
          );
          if (result.status === "committed")
            return {
              status: "committed",
              draftId: upload.draftId,
              revision: upload.revision + 1,
            } as const;
          failure = result.status;
        } catch (error) {
          if (!(error instanceof UploadCommitRejected)) throw error;
          failure = error.code;
        }
      }
      await leases.finishProcessing(processing, authorize);
      await sessions.delete(identity);
      return { status: failure };
    });
  }
}

export function discardOrphanedUploadFiles(
  manager: EntityManager,
  accountId: string,
  hashes: string[],
  discard: (sha256: string) => Promise<void>,
) {
  return manager
    .getRepository(verifiedBlobs)
    .findBy({ accountId, sha256: In(hashes) })
    .then(async (stored) => {
      const registered = new Set(stored.map(({ sha256 }) => sha256));
      for (const sha256 of hashes) {
        if (!registered.has(sha256)) await discard(sha256);
      }
    });
}
