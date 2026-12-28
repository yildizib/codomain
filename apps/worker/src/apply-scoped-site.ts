import {
  readExportSnapshotFiles,
  readSiteDraft,
  replaceScopedSiteContent,
} from "@codomain/content/composition";
import {
  hasSiteDeletion,
  hasVersionDeletion,
} from "@codomain/operations/composition";
import {
  readPublishingSite,
  readScopedRestoreVersions,
  replaceScopedRestoreVersions,
  revokeDraftLink,
} from "@codomain/publishing/composition";
import {
  readScopedRestoreSite,
  replaceScopedRestoreSite,
} from "@codomain/sites/composition";
import {
  applyScopedRestore,
  type Manager,
  type ScopedRestoreInput,
} from "./apply-scoped-restore.js";

async function readSiteState(
  manager: Manager,
  accountId: string,
  siteId: string,
) {
  const site = await readScopedRestoreSite(manager, accountId, siteId);
  if (site && site.state !== "online" && site.state !== "offline")
    throw new Error("A site in trash cannot be replaced or restored.");
  const publishing = await readPublishingSite(manager, siteId);
  const versions = await readScopedRestoreVersions(manager, siteId);
  const draft = await readSiteDraft(manager, siteId);
  const snapshots = [];
  for (const { id: snapshotId } of [...versions, ...(draft ? [draft] : [])])
    snapshots.push({
      snapshotId,
      files: await readExportSnapshotFiles(manager, {
        accountId,
        siteId,
        snapshotId,
      }),
    });
  return { site, publishing, versions, draft, snapshots };
}

export async function applyScopedSite(input: ScopedRestoreInput) {
  const { command, evidence, currentFiles } = input;
  const { target } = command;
  if (
    target.scope !== "site" ||
    command.backupManifestSha256 !== evidence.manifestSha256
  ) {
    throw new Error(
      "This replacement requires the exact verified site scope and manifest.",
    );
  }
  const { accountId, siteId } = target;

  return applyScopedRestore(input, {
    async read(active, source) {
      if (await hasSiteDeletion(active, siteId))
        throw new Error("The selected site was permanently deleted.");
      const before = await readSiteState(active, accountId, siteId);
      const { site, ...state } = await readSiteState(source, accountId, siteId);
      if (!site)
        throw new Error("The selected site is unavailable in the archive.");
      for (const { id } of state.versions)
        if (await hasVersionDeletion(active, id))
          throw new Error("An archived version was permanently deleted.");
      return { before, after: { ...state, site } };
    },
    backup: ({ snapshots, ...state }) => ({
      state: { target, ...state },
      files: snapshots.flatMap(({ snapshotId, files }) =>
        files.map((file) => ({ ...file, snapshotId })),
      ),
    }),
    files: ({ snapshots }) => snapshots.flatMap(({ files }) => files),
    async replace(active, { after }, { stagingId, capacity, now }) {
      const { site, publishing, versions, draft, snapshots } = after;
      // A result above the site limit is allowed and shown as overage.
      if ((await replaceScopedRestoreSite(active, site, now)) === "inserted")
        await capacity.allocate();
      await revokeDraftLink(active, siteId);
      const draftFiles = snapshots.find(
        ({ snapshotId }) => snapshotId === draft?.id,
      )?.files;
      await replaceScopedSiteContent(
        active,
        { accountId, siteId },
        {
          draft: draft
            ? { settings: draft.settings, files: draftFiles ?? [] }
            : null,
          versions: snapshots.filter(
            ({ snapshotId }) => snapshotId !== draft?.id,
          ),
        },
        currentFiles,
        stagingId,
        now,
      );
      await replaceScopedRestoreVersions(
        active,
        siteId,
        { publishing, versions },
        now,
      );
    },
  });
}
