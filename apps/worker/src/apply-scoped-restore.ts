import { createHash, randomUUID } from "node:crypto";
import {
  serializeScopedRestoreAction,
  type ScopedRestoreAction,
} from "@codomain/contracts/admin";
import type { PrivateUploadFiles } from "@codomain/content/composition";
import {
  lockActiveAdmin,
  lockSiteOwnerAccess,
} from "@codomain/identity/composition";
import {
  captureScopedRestoreBackup,
  claimScopedRestoreAuthorization,
  consumeScopedRestoreAuthorization,
  recordAdminAudit,
} from "@codomain/operations/composition";
import { lockSiteCapacity } from "@codomain/usage/composition";
import type { createWorkerDatabase } from "./database.js";
import {
  digestScopedRestoreEvidence,
  previewScopedRestore,
} from "./scoped-restore-preview.js";

type Database = ReturnType<typeof createWorkerDatabase>;
export type Manager = Database["manager"];
type RestoreFile = { path: string; sha256: string; size: number };

export interface ScopedRestoreInput {
  current: Database;
  archived: Database;
  actor: Parameters<typeof consumeScopedRestoreAuthorization>[1];
  authorizationId: string;
  // Identifies the durable outcome of this run in the audit log.
  requestId: string;
  command: ScopedRestoreAction;
  evidence: Parameters<typeof previewScopedRestore>[3];
  currentFiles: PrivateUploadFiles;
  archivedFiles: PrivateUploadFiles;
  backupDirectory: string;
  verifyBoundary: (active: Manager, source: Manager) => Promise<void>;
}

export interface ScopedReplacementContext {
  stagingId: string;
  capacity: Awaited<ReturnType<typeof lockSiteCapacity>>;
  now: Date;
}

interface ScopedReplacement<Before, After> {
  read(
    active: Manager,
    source: Manager,
  ): Promise<{ before: Before; after: After }>;
  backup(before: Before): { state: object; files: readonly RestoreFile[] };
  files(after: After): readonly RestoreFile[];
  replace(
    active: Manager,
    reviewed: { before: Before; after: After },
    context: ScopedReplacementContext,
  ): Promise<void>;
  // Only an account scope can return an owner that no longer exists.
  absentOwner?: {
    matches(before: Before): boolean;
    restore(active: Manager, after: After): Promise<void>;
  };
}

async function stageArchivedFiles(
  { currentFiles, archivedFiles }: ScopedRestoreInput,
  accountId: string,
  stagingId: string,
  files: readonly RestoreFile[],
) {
  const existing = new Set(await currentFiles.verifiedHashes(accountId));
  for (const file of new Map(
    files.map((entry) => [entry.sha256, entry]),
  ).values()) {
    const staged = await currentFiles.stage(
      stagingId,
      file,
      archivedFiles.streamVerified(accountId, file.sha256),
      new AbortController().signal,
    );
    if (staged.status !== "staged")
      throw new Error("An archived file could not be staged and verified.");
    if (existing.has(file.sha256)) {
      const hash = createHash("sha256");
      for await (const chunk of currentFiles.streamVerified(
        accountId,
        file.sha256,
      ))
        hash.update(chunk);
      if (hash.digest("hex") !== file.sha256)
        throw new Error("An installed blob conflicts with the verified input.");
    }
  }
}

export async function applyScopedRestore<Before, After>(
  input: ScopedRestoreInput,
  scope: ScopedReplacement<Before, After>,
) {
  const {
    current,
    archived,
    actor,
    authorizationId,
    requestId,
    command,
    evidence,
    currentFiles,
    backupDirectory,
    verifyBoundary,
  } = input;
  const { target } = command;
  const { accountId } = target;
  const readReviewed = async (active: Manager, source: Manager) => {
    await verifyBoundary(active, source);
    const preview = await previewScopedRestore(
      active,
      source,
      target,
      evidence,
      new Date(),
    );
    if (preview.previewSha256 !== command.previewSha256)
      throw new Error(
        `The selected ${target.scope} changed after the preview.`,
      );
    return scope.read(active, source);
  };

  const serialized = serializeScopedRestoreAction(command);
  const reviewed = await current.transaction(
    "REPEATABLE READ",
    async (active) => {
      if (
        !(await lockActiveAdmin(active, actor)) ||
        !(await claimScopedRestoreAuthorization(
          active,
          actor,
          authorizationId,
          serialized,
          new Date(),
        ))
      ) {
        throw new Error("The exact restore authorization is unavailable.");
      }
      return archived.transaction("REPEATABLE READ", (source) =>
        readReviewed(active, source),
      );
    },
  );
  const backup = await captureScopedRestoreBackup(
    backupDirectory,
    scope.backup(reviewed.before),
    (sha256) => currentFiles.streamVerified(accountId, sha256),
  );
  const expected = digestScopedRestoreEvidence(reviewed);
  const stagingId = randomUUID();
  try {
    await stageArchivedFiles(
      input,
      accountId,
      stagingId,
      scope.files(reviewed.after),
    );
    return await current.transaction("SERIALIZABLE", async (active) => {
      if (!(await lockActiveAdmin(active, actor, "pessimistic_write")))
        throw new Error("The administrator is no longer eligible.");
      // The orphan file sweep takes this lock before deleting unreferenced files.
      const lockCapacity = () => lockSiteCapacity(active, accountId);
      const absentOwner = scope.absentOwner?.matches(reviewed.before)
        ? scope.absentOwner
        : undefined;
      const existingCapacity = absentOwner ? undefined : await lockCapacity();
      if (
        !absentOwner &&
        (await lockSiteOwnerAccess(active, accountId, "pessimistic_write")) !==
          "available"
      )
        throw new Error("The selected account is no longer eligible.");
      return archived.transaction("REPEATABLE READ", async (source) => {
        const observed = await readReviewed(active, source);
        if (digestScopedRestoreEvidence(observed) !== expected)
          throw new Error(
            `The verified backup no longer matches the ${target.scope} to replace.`,
          );
        if (
          !(await consumeScopedRestoreAuthorization(
            active,
            actor,
            authorizationId,
            serialized,
            new Date(),
          ))
        )
          throw new Error("The exact restore authorization is unavailable.");
        const now = new Date();
        await absentOwner?.restore(active, observed.after);
        const capacity = existingCapacity ?? (await lockCapacity());
        await scope.replace(active, observed, { stagingId, capacity, now });
        await recordAdminAudit(
          active,
          {
            actor: actor.adminId,
            action: `restore.${target.scope}.replaced`,
            outcome: "succeeded",
            occurredAt: now,
            details: {
              ...target,
              authorizationId,
              reason: command.reason,
              backupManifestSha256: command.backupManifestSha256,
              previewSha256: command.previewSha256,
              preRestoreBackupId: backup.id,
              preRestoreBackupSha256: backup.sha256,
            },
          },
          requestId,
        );
        await verifyBoundary(active, source);
        return backup;
      });
    });
  } finally {
    await currentFiles.discardStaged(stagingId).catch(() => {
      console.error(`Unable to remove scoped restore staging ${stagingId}.`);
    });
  }
}
