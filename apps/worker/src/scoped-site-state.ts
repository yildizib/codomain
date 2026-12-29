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
import { readScopedRestoreSite } from "@codomain/sites/composition";
import type {
  Manager,
  ScopedReplacementContext,
  ScopedRestoreInput,
} from "./apply-scoped-restore.js";

export async function readScopedSiteState(
  manager: Manager,
  accountId: string,
  siteId: string,
) {
  const site = await readScopedRestoreSite(manager, accountId, siteId);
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

type SiteState = Awaited<ReturnType<typeof readScopedSiteState>>;

export async function readArchivedSiteState(
  active: Manager,
  source: Manager,
  accountId: string,
  siteId: string,
) {
  if (await hasSiteDeletion(active, siteId))
    throw new Error("The selected site was permanently deleted.");
  const { site, ...state } = await readScopedSiteState(
    source,
    accountId,
    siteId,
  );
  if (!site)
    throw new Error("The selected site is unavailable in the archive.");
  for (const { id } of state.versions)
    if (await hasVersionDeletion(active, id))
      throw new Error("An archived version was permanently deleted.");
  return { ...state, site };
}

export function backupSiteState({ snapshots, ...state }: SiteState) {
  return {
    state,
    files: snapshots.flatMap(({ snapshotId, files }) =>
      files.map((file) => ({ ...file, snapshotId })),
    ),
  };
}

// The site row itself must already be replaced in this transaction.
export async function replaceSiteState(
  active: Manager,
  owner: { accountId: string; siteId: string },
  { publishing, versions, draft, snapshots }: Omit<SiteState, "site">,
  currentFiles: ScopedRestoreInput["currentFiles"],
  { stagingId, now }: ScopedReplacementContext,
) {
  await revokeDraftLink(active, owner.siteId);
  const draftFiles = snapshots.find(
    ({ snapshotId }) => snapshotId === draft?.id,
  )?.files;
  await replaceScopedSiteContent(
    active,
    owner,
    {
      draft: draft
        ? { settings: draft.settings, files: draftFiles ?? [] }
        : null,
      versions: snapshots.filter(({ snapshotId }) => snapshotId !== draft?.id),
    },
    currentFiles,
    stagingId,
    now,
  );
  await replaceScopedRestoreVersions(
    active,
    owner.siteId,
    { publishing, versions },
    now,
  );
}

// A result above the site limit is allowed and shown as overage.
export async function changeSiteSlots(
  { allocate, release }: ScopedReplacementContext["capacity"],
  change: number,
) {
  for (let slot = 0; slot < Math.abs(change); slot++)
    await (change > 0 ? allocate() : release());
}
