import { mkdir, rmdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import {
  scopedRestoreRunRequestSchema,
  serializeScopedRestoreAction,
  type AdminRestorePreview,
} from "@codomain/contracts/admin";
import { PrivateUploadFiles } from "@codomain/content/composition";
import { RedisAdminSessions } from "@codomain/identity/composition";
import {
  awaitScopedRestoreRequest,
  endScopedRestoreRun,
  markScopedRestoreRunning,
  offerScopedRestore,
  recordAdminAudit,
} from "@codomain/operations/composition";
import type { Redis } from "ioredis";
import { applyScopedAccount } from "./apply-scoped-account.js";
import type { ScopedRestoreInput } from "./apply-scoped-restore.js";
import { applyScopedSite } from "./apply-scoped-site.js";
import { applyScopedVersion } from "./apply-scoped-version.js";

const heartbeatMilliseconds = 5000;

export function readScopedRestoreStorage(paths: readonly string[]) {
  const [backupDirectory, currentRoot, archivedRoot] = paths;
  if (
    paths.length !== 3 ||
    !backupDirectory ||
    !currentRoot ||
    !archivedRoot ||
    !paths.every(isAbsolute) ||
    currentRoot === archivedRoot
  ) {
    throw new Error(
      "Separate current, archived and backup storage is required.",
    );
  }
  return { backupDirectory, currentRoot, archivedRoot };
}

interface ScopedRestoreService extends Pick<
  ScopedRestoreInput,
  "current" | "archived" | "evidence" | "verifyBoundary"
> {
  redis: Redis;
  state: string;
  storage: ReturnType<typeof readScopedRestoreStorage>;
  preview: AdminRestorePreview;
  onRequest: () => void;
}

// Waits for one Super Admin request for the published preview, runs it once
// and records a durable outcome under the ID that the panel asks about.
export async function serveScopedRestore({
  redis,
  state,
  storage: { backupDirectory, currentRoot, archivedRoot },
  preview,
  current,
  archived,
  evidence,
  onRequest,
  verifyBoundary,
}: ScopedRestoreService) {
  const project = basename(state);
  if (!/^[a-z][a-z0-9-]+$/.test(project))
    throw new Error("Invalid isolated project state path.");
  if (!(await offerScopedRestore(redis, preview.previewSha256)))
    throw new Error("Another recovery Worker already waits for this preview.");
  const received = await awaitScopedRestoreRequest(
    redis,
    preview.previewSha256,
    Date.parse(preview.expiresAt),
  );
  if (!received) throw new Error("No recovery request arrived in time.");
  onRequest();
  const { command, authorizationId, requestId, ...actor } =
    scopedRestoreRunRequestSchema.parse(JSON.parse(received));
  const { target, backupManifestSha256, previewSha256 } = preview;
  const run = { requestId, adminId: actor.adminId };
  const heartbeat = setInterval(() => {
    // A missed heartbeat only makes the panel report an unknown outcome.
    markScopedRestoreRunning(redis, run).catch(() => {});
  }, heartbeatMilliseconds);
  try {
    await markScopedRestoreRunning(redis, run);
    if (
      serializeScopedRestoreAction(command) !==
      serializeScopedRestoreAction({
        ...command,
        target,
        backupManifestSha256,
        previewSha256,
      })
    )
      throw new Error("The request does not match the published preview.");
    const lock = join(dirname(state), `.operation-${project}`);
    await mkdir(lock);
    try {
      const sessions = new RedisAdminSessions(redis);
      const replaceScope = {
        account: applyScopedAccount,
        site: applyScopedSite,
        version: applyScopedVersion,
      }[target.scope];
      return await replaceScope({
        current,
        archived,
        command,
        authorizationId,
        requestId,
        actor,
        evidence,
        currentFiles: new PrivateUploadFiles(currentRoot, "restore-staging"),
        archivedFiles: new PrivateUploadFiles(archivedRoot),
        backupDirectory,
        verifyBoundary: async (active, archive) => {
          const session = await sessions.readByDigest(actor.sessionDigest);
          if (
            session?.adminId !== actor.adminId ||
            session.version !== actor.version
          )
            throw new Error("The authorizing administrator session changed.");
          await verifyBoundary(active, archive);
        },
      });
    } finally {
      await rmdir(lock);
    }
  } catch (error) {
    // A committed replacement already owns this audit ID, so an ambiguous
    // commit can never be recorded as a failure.
    await recordAdminAudit(
      current.manager,
      {
        actor: actor.adminId,
        action: `restore.${target.scope}.failed`,
        outcome: "failed",
        occurredAt: new Date(),
        details: {
          ...target,
          authorizationId,
          reason: command.reason,
          backupManifestSha256,
          previewSha256,
        },
      },
      requestId,
    ).catch(() => {
      console.error(
        `No failure was recorded for request ${requestId}. Check the audit log for its outcome.`,
      );
    });
    throw error;
  } finally {
    clearInterval(heartbeat);
    await endScopedRestoreRun(redis, run).catch(() => {});
  }
}
