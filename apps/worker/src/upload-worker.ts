import {
  PostgresUploadAdmission,
  PostgresUploadCommit,
  discardOrphanedUploadFiles,
  PrivateUploadFiles,
  pruneExpiredUploads,
  readDraftLeaseSeconds,
  scanWithClamAv,
  uploadSessionExists,
  verifyUploadFile,
} from "@codomain/content/composition";
import { queuedUploadSchema } from "@codomain/contracts/mcp-sites";
import { lockActiveMcpCredential } from "@codomain/identity/composition";
import {
  mcpOperationUpdatesChannel,
  PostgresMcpOperations,
  recordAdminAudit,
  recordSiteActivity,
  recordUploadAlerts,
} from "@codomain/operations/composition";
import {
  draftUrl,
  ensureDraftLink,
  readActiveDraftLink,
} from "@codomain/publishing/composition";
import {
  lockDraftLinkSite,
  lockOwnedActiveSite,
  readPlatformAddresses,
} from "@codomain/sites/composition";
import {
  lockExistingAccountCapacity,
  lockStorageCapacity,
} from "@codomain/usage/composition";
import { Redis } from "ioredis";
import { recordCommittedStorageNotices } from "./storage-notification-delivery.js";
import type { createWorkerDatabase } from "./database.js";

// One lost file must fail its own upload, not stop every later one.
function lostFile(error: unknown): undefined {
  if (error instanceof Error && "code" in error && error.code === "ENOENT")
    return undefined;
  throw error;
}

export function createUploadWorker(
  database: ReturnType<typeof createWorkerDatabase>,
  env: NodeJS.ProcessEnv,
  redisHost: string,
  publisher: Pick<Redis, "publish" | "disconnect"> = new Redis({
    host: redisHost,
    maxRetriesPerRequest: 1,
  }),
) {
  const uploadDirectory =
    env.CODOMAIN_UPLOAD_DIRECTORY ?? "/var/lib/codomain/uploads";
  const files = new PrivateUploadFiles(uploadDirectory);
  const restoreFiles = new PrivateUploadFiles(
    uploadDirectory,
    "restore-staging",
  );
  const scanner = { host: env.CODOMAIN_CLAMAV_HOST ?? "clamav", port: 3310 };
  const inactivitySeconds = readDraftLeaseSeconds(
    env.CODOMAIN_DRAFT_LEASE_SECONDS,
  );
  const { suffix } = readPlatformAddresses(
    env,
    env.CODOMAIN_PANEL_ORIGIN ?? "http://localhost",
  );
  const ports = {
    lockCapacity: lockStorageCapacity,
    authorize: async (
      manager: typeof database.manager,
      actor: { accountId: string; tokenId: string },
      siteId: string,
    ) =>
      (await lockActiveMcpCredential(manager, actor)) &&
      (await lockOwnedActiveSite(manager, actor.accountId, siteId)),
  };
  const admission = new PostgresUploadAdmission(
    database.manager,
    inactivitySeconds,
    ports,
  );
  const operations = new PostgresMcpOperations(database.manager);
  const notify = (accountId: string) =>
    publisher.publish(mcpOperationUpdatesChannel, accountId);
  let nextOrphanScan = 0;

  return {
    close: () => publisher.disconnect(),
    async sweep() {
      await pruneExpiredUploads(database.manager, new Date());
      for (const job of await operations.pendingUploadCommits()) {
        const request = queuedUploadSchema.parse(job.input);
        const actor = { accountId: job.accountId, tokenId: job.tokenId };
        if (!(await operations.startUploadCommit(job.id))) continue;
        await notify(actor.accountId);
        const current = await admission.inspect(
          actor,
          request.siteId,
          request.uploadId,
        );
        if (current.status !== "available" || !current.upload.processingUntil) {
          await operations.finishUploadCommit(job.id, async () => ({
            status: "failed",
            result: { status: "stale" },
          }));
          await notify(actor.accountId);
          continue;
        }

        let outcome:
          Awaited<ReturnType<typeof verifyUploadFile>> | "files-missing" =
          "clean";
        const verified = new Set<string>();
        const stagedHashes = new Set(
          current.upload.missing.map(({ sha256 }) => sha256),
        );
        for (const file of current.upload.files) {
          const milliseconds =
            current.upload.processingUntil.getTime() - Date.now();
          if (milliseconds <= 0) {
            outcome = "unavailable";
            break;
          }
          const signal = AbortSignal.timeout(Math.min(milliseconds, 30_000));
          const staged = stagedHashes.has(file.sha256);
          const bytes = staged
            ? await files.readStaged(request.uploadId, file.sha256, signal)
            : await files
                .readVerified(actor.accountId, file.sha256, signal)
                .catch(lostFile);
          if (!bytes) {
            outcome = "files-missing";
            break;
          }
          outcome = await verifyUploadFile(file, bytes, (content) =>
            staged && !verified.has(file.sha256)
              ? scanWithClamAv(scanner, content, signal)
              : Promise.resolve("clean"),
          );
          if (outcome !== "clean") break;
          verified.add(file.sha256);
        }
        if (outcome === "unavailable") continue;

        const verification = outcome;
        const finished = await operations.finishUploadCommit(
          job.id,
          async (manager) => {
            const commit = new PostgresUploadCommit(
              manager,
              inactivitySeconds,
              ports,
              files,
              recordCommittedStorageNotices,
            );
            const result = await commit.finish(
              actor,
              request.siteId,
              request.uploadId,
              verification,
            );
            if (result.status === "committed") {
              await recordSiteActivity(
                manager,
                { accountId: actor.accountId, channel: "mcp" },
                request.siteId,
                new Date(),
                "upload.committed",
              );
              const site = await lockDraftLinkSite(
                manager,
                actor.accountId,
                request.siteId,
              );
              if (!site) throw new Error("Committed draft site was not found.");
              const linkToken =
                result.revision === 1
                  ? await ensureDraftLink(
                      manager,
                      request.siteId,
                      result.draftId,
                      site.generation,
                    )
                  : (
                      await readActiveDraftLink(
                        manager,
                        request.siteId,
                        result.draftId,
                        site.generation,
                      )
                    )?.token;
              return {
                status: "completed",
                result: {
                  ...result,
                  draftUrl: linkToken
                    ? draftUrl(linkToken, site.label, suffix)
                    : null,
                },
              };
            }
            if (result.status === "infected") {
              const now = new Date();
              await recordSiteActivity(
                manager,
                { accountId: actor.accountId, channel: "mcp" },
                request.siteId,
                now,
                "upload.infected",
              );
              await recordAdminAudit(manager, {
                actor: actor.accountId,
                action: "upload.infected",
                outcome: "failed",
                occurredAt: now,
              });
              await recordUploadAlerts(manager, actor.accountId, now);
            }
            return {
              status: "failed",
              result,
            };
          },
        );
        if (!finished) continue;
        await files.discardStaged(request.uploadId);
        await notify(actor.accountId);
      }

      for (const uploadId of await files.stagedUploadIds())
        if (!(await uploadSessionExists(database.manager, uploadId)))
          await files.discardStaged(uploadId);
      if (Date.now() >= nextOrphanScan) {
        // A restore grant lasts at most an hour, so a day-old directory is abandoned.
        await restoreFiles.discardStagedBefore(
          new Date(Date.now() - 24 * 60 * 60_000),
        );
        for (const accountId of await files.verifiedAccountIds()) {
          const hashes = await files.verifiedHashes(accountId);
          if (!hashes.length) continue;
          await database.transaction(async (manager) => {
            // A restore installs files before its absent account is committed.
            if (!(await lockExistingAccountCapacity(manager, accountId)))
              return;
            await discardOrphanedUploadFiles(
              manager,
              accountId,
              hashes,
              (sha256) => files.discardVerified(accountId, sha256),
            );
          });
        }
        nextOrphanScan = Date.now() + 60 * 60_000;
      }
    },
  };
}
