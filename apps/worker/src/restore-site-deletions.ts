import {
  deleteSiteDraft,
  readSiteDraft,
  releaseSiteSnapshotFiles,
} from "@codomain/content/composition";
import { markSiteDeletionProtected } from "@codomain/operations/composition";
import { deleteSiteDraftLinks } from "@codomain/publishing/composition";
import { removeRestoredSite } from "@codomain/sites/composition";
import { lockSiteCapacity } from "@codomain/usage/composition";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export async function reconcileRestoredSiteDeletions(
  manager: Parameters<typeof removeRestoredSite>[0],
  records: readonly { name: string; data: Readonly<Record<string, unknown>> }[],
) {
  for (const { name, data } of records) {
    if (data.kind !== "site") continue;
    const siteId = data.id;
    if (
      typeof siteId !== "string" ||
      !uuid.test(siteId) ||
      name !== `site-${siteId}.json`
    ) {
      throw new Error("Invalid protected site deletion.");
    }
    await removeRestoredSite(manager, siteId, async (accountId, allocated) => {
      if (allocated) {
        const capacity = await lockSiteCapacity(manager, accountId);
        await capacity.release();
      }
      const draft = await readSiteDraft(manager, siteId);
      await deleteSiteDraftLinks(manager, siteId, draft?.id);
      await deleteSiteDraft(manager, siteId);
      await releaseSiteSnapshotFiles(manager, { accountId, siteId });
    });
    await markSiteDeletionProtected(manager, siteId, { requirePending: false });
  }
}
