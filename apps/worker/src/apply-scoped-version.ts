import {
  readExportSnapshotFiles,
  replaceScopedVersionFiles,
} from "@codomain/content/composition";
import { hasVersionDeletion } from "@codomain/operations/composition";
import {
  insertScopedRestoreVersion,
  readPublishingSite,
  readScopedRestoreVersion,
  replaceScopedRestoreVersion,
  scheduleSeoReport,
} from "@codomain/publishing/composition";
import { lockOwnedActiveSite } from "@codomain/sites/composition";
import {
  applyScopedRestore,
  type Manager,
  type ScopedRestoreInput,
} from "./apply-scoped-restore.js";

export async function applyScopedVersion(input: ScopedRestoreInput) {
  const { command, evidence, currentFiles } = input;
  const { target } = command;
  if (
    target.scope !== "version" ||
    command.backupManifestSha256 !== evidence.manifestSha256
  ) {
    throw new Error(
      "This replacement requires the exact verified version scope and manifest.",
    );
  }
  const { accountId, siteId, versionId } = target;
  const snapshot = { accountId, siteId, snapshotId: versionId };
  const readVersion = async (manager: Manager) => {
    const version = await readScopedRestoreVersion(manager, siteId, versionId);
    if (version?.trashExpiresAt)
      throw new Error("Only an untrashed version can be replaced or restored.");
    const publishing = await readPublishingSite(manager, siteId);
    const files = await readExportSnapshotFiles(manager, snapshot);
    return { version, publishing, files };
  };

  return applyScopedRestore(input, {
    async read(active, source) {
      if (await hasVersionDeletion(active, versionId))
        throw new Error("The selected version was permanently deleted.");
      const before = await readVersion(active);
      const { version, ...state } = await readVersion(source);
      if (!version)
        throw new Error("The selected version is unavailable in the archive.");
      if (before.version && before.version.number !== version.number)
        throw new Error(
          "The archived version conflicts with the current number.",
        );
      return { before, after: { ...state, version } };
    },
    backup: ({ files, version, publishing }) => ({
      state: { target, version, publishing },
      files,
    }),
    files: ({ files }) => files,
    async replace(active, { before, after }, { stagingId, now }) {
      if (
        !(await lockOwnedActiveSite(
          active,
          accountId,
          siteId,
          "pessimistic_write",
        ))
      )
        throw new Error("The selected site is no longer eligible.");
      if (before.version)
        await replaceScopedRestoreVersion(
          active,
          before.version,
          after.version,
        );
      else await insertScopedRestoreVersion(active, after.version);
      await replaceScopedVersionFiles(
        active,
        snapshot,
        after.files,
        currentFiles,
        stagingId,
      );
      await scheduleSeoReport(active, versionId, now, true);
    },
  });
}
