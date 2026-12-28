import { createHash, randomUUID } from "node:crypto";
import {
  serializeScopedRestoreAction,
  type ScopedRestoreAction,
} from "@codomain/contracts/admin";
import {
  readExportSnapshotFiles,
  replaceScopedVersionFiles,
  type PrivateUploadFiles,
} from "@codomain/content/composition";
import {
  lockActiveAdmin,
  lockSiteOwnerAccess,
} from "@codomain/identity/composition";
import {
  captureScopedVersionBackup,
  consumeScopedRestoreAuthorization,
  claimScopedRestoreAuthorization,
  hasVersionDeletion,
  recordAdminAudit,
} from "@codomain/operations/composition";
import {
  insertScopedRestoreVersion,
  readPublishingSite,
  readScopedRestoreVersion,
  replaceScopedRestoreVersion,
  scheduleSeoReport,
} from "@codomain/publishing/composition";
import { lockOwnedActiveSite } from "@codomain/sites/composition";
import type { createWorkerDatabase } from "./database.js";
import {
  digestScopedRestoreEvidence,
  previewScopedRestore,
} from "./scoped-restore-preview.js";

type Database = ReturnType<typeof createWorkerDatabase>;
type Manager = Database["manager"];
type Actor = Parameters<typeof consumeScopedRestoreAuthorization>[1];
type Evidence = Parameters<typeof previewScopedRestore>[3];
type Target = Extract<ScopedRestoreAction["target"], { scope: "version" }>;

async function readVersion(manager: Manager, target: Target) {
  const version = await readScopedRestoreVersion(
    manager,
    target.siteId,
    target.versionId,
  );
  if (version?.trashExpiresAt)
    throw new Error("Only an untrashed version can be replaced or restored.");
  const publishing = await readPublishingSite(manager, target.siteId);
  const files = await readExportSnapshotFiles(manager, {
    accountId: target.accountId,
    siteId: target.siteId,
    snapshotId: target.versionId,
  });
  return { version, publishing, files };
}

export async function applyScopedVersion(input: {
  current: Database;
  archived: Database;
  actor: Actor;
  authorizationId: string;
  command: ScopedRestoreAction;
  evidence: Evidence;
  currentFiles: PrivateUploadFiles;
  archivedFiles: PrivateUploadFiles;
  backupDirectory: string;
  verifyBoundary: (active: Manager, source: Manager) => Promise<void>;
}) {
  const {
    current,
    archived,
    actor,
    authorizationId,
    command,
    evidence,
    currentFiles,
    archivedFiles,
    backupDirectory,
    verifyBoundary,
  } = input;
  const { target } = command;
  if (
    target.scope !== "version" ||
    command.backupManifestSha256 !== evidence.manifestSha256
  ) {
    throw new Error(
      "This replacement requires the exact verified version scope and manifest.",
    );
  }
  const readReviewedVersion = async (active: Manager, source: Manager) => {
    await verifyBoundary(active, source);
    const preview = await previewScopedRestore(
      active,
      source,
      target,
      evidence,
      new Date(),
    );
    if (preview.previewSha256 !== command.previewSha256)
      throw new Error("The selected version changed after the preview.");
    if (await hasVersionDeletion(active, target.versionId))
      throw new Error("The selected version was permanently deleted.");
    const before = await readVersion(active, target);
    const { version: archivedVersion, ...archivedState } = await readVersion(
      source,
      target,
    );
    if (!archivedVersion)
      throw new Error("The selected version is unavailable in the archive.");
    const after = { ...archivedState, version: archivedVersion };
    if (before.version && before.version.number !== after.version.number)
      throw new Error(
        "The archived version conflicts with the current number.",
      );
    return { before, after };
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
        readReviewedVersion(active, source),
      );
    },
  );
  const backup = await captureScopedVersionBackup(
    backupDirectory,
    {
      state: {
        target,
        version: reviewed.before.version,
        publishing: reviewed.before.publishing,
      },
      files: reviewed.before.files,
    },
    (sha256) => currentFiles.streamVerified(target.accountId, sha256),
  );
  const expected = digestScopedRestoreEvidence(reviewed);
  const stagingId = randomUUID();
  try {
    const existing = new Set(
      await currentFiles.verifiedHashes(target.accountId),
    );
    for (const file of new Map(
      reviewed.after.files.map((file) => [file.sha256, file]),
    ).values()) {
      const staged = await currentFiles.stage(
        stagingId,
        file,
        archivedFiles.streamVerified(target.accountId, file.sha256),
        new AbortController().signal,
      );
      if (staged.status !== "staged")
        throw new Error(
          "An archived version file could not be staged and verified.",
        );
      if (existing.has(file.sha256)) {
        const hash = createHash("sha256");
        for await (const chunk of currentFiles.streamVerified(
          target.accountId,
          file.sha256,
        ))
          hash.update(chunk);
        if (hash.digest("hex") !== file.sha256)
          throw new Error(
            "An installed blob conflicts with the verified input.",
          );
      }
    }
    return await current.transaction("SERIALIZABLE", async (active) => {
      if (
        !(await lockActiveAdmin(active, actor, "pessimistic_write")) ||
        (await lockSiteOwnerAccess(
          active,
          target.accountId,
          "pessimistic_write",
        )) !== "available" ||
        !(await lockOwnedActiveSite(
          active,
          target.accountId,
          target.siteId,
          "pessimistic_write",
        ))
      ) {
        throw new Error(
          "The administrator or selected site is no longer eligible.",
        );
      }
      return archived.transaction("REPEATABLE READ", async (source) => {
        const observed = await readReviewedVersion(active, source);
        if (digestScopedRestoreEvidence(observed) !== expected)
          throw new Error(
            "The verified backup no longer matches the version to replace.",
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

        if (observed.before.version)
          await replaceScopedRestoreVersion(
            active,
            observed.before.version,
            observed.after.version,
          );
        else await insertScopedRestoreVersion(active, observed.after.version);
        await replaceScopedVersionFiles(
          active,
          {
            accountId: target.accountId,
            siteId: target.siteId,
            snapshotId: target.versionId,
          },
          observed.after.files,
          currentFiles,
          stagingId,
        );
        await scheduleSeoReport(active, target.versionId, new Date(), true);
        await recordAdminAudit(active, {
          actor: actor.adminId,
          action: "restore.version.replaced",
          outcome: "succeeded",
          occurredAt: new Date(),
          details: {
            ...target,
            authorizationId,
            reason: command.reason,
            backupManifestSha256: command.backupManifestSha256,
            previewSha256: command.previewSha256,
            preRestoreBackupId: backup.id,
            preRestoreBackupSha256: backup.sha256,
          },
        });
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
