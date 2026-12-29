import type { EntityManager } from "typeorm";
import { releaseSiteSnapshotFiles } from "./draft-snapshot.js";
import { discardSiteDraftLease } from "./postgres-draft-leases.js";
import { replaceScopedVersionFiles } from "./restore-version-files.js";
import { createEmptySiteDraft, deleteSiteDraft } from "./site-draft.js";

type RestoreFiles = Parameters<typeof replaceScopedVersionFiles>[2];

// The caller holds the account capacity lock, which excludes the orphan sweep.
export async function replaceScopedSiteContent(
  manager: EntityManager,
  owner: { accountId: string; siteId: string },
  archived: {
    draft: { settings?: object | undefined; files: RestoreFiles } | null;
    versions: readonly { snapshotId: string; files: RestoreFiles }[];
  },
  storage: Parameters<typeof replaceScopedVersionFiles>[3],
  stagedId: string,
  now: Date,
) {
  await discardSiteDraftLease(manager, owner.siteId);
  await releaseSiteSnapshotFiles(manager, owner);
  await deleteSiteDraft(manager, owner.siteId);
  const draftId = await createEmptySiteDraft(
    manager,
    owner.siteId,
    now,
    archived.draft?.settings,
  );
  for (const { snapshotId, files } of [
    ...archived.versions,
    { snapshotId: draftId, files: archived.draft?.files ?? [] },
  ]) {
    await replaceScopedVersionFiles(
      manager,
      { ...owner, snapshotId },
      files,
      storage,
      stagedId,
    );
  }
  return draftId;
}
