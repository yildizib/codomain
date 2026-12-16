import { releaseSnapshotFiles } from "@codomain/content/composition";
import { removeRestoredVersion } from "@codomain/publishing/composition";
import {
  readSiteAccountId,
  takeRestoredSiteOffline,
} from "@codomain/sites/composition";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export async function reconcileRestoredVersionDeletions(
  manager: Parameters<typeof removeRestoredVersion>[0],
  records: readonly { name: string; data: Readonly<Record<string, unknown>> }[],
) {
  for (const { name, data } of records) {
    if (data.kind !== "version") continue;
    const { accountId, siteId, versionId, versionNumber } = data;
    if (
      typeof accountId !== "string" ||
      !uuid.test(accountId) ||
      typeof siteId !== "string" ||
      !uuid.test(siteId) ||
      typeof versionId !== "string" ||
      !uuid.test(versionId) ||
      name !== `version-${versionId}.json` ||
      typeof versionNumber !== "number" ||
      !Number.isInteger(versionNumber) ||
      versionNumber < 1 ||
      versionNumber > 2_147_483_647
    ) {
      throw new Error("Invalid protected version deletion.");
    }
    const owner = await readSiteAccountId(manager, siteId);
    if (!owner) continue;
    if (owner !== accountId)
      throw new Error("Protected version deletion has inconsistent ownership.");
    const { clearedLiveSelection } = await removeRestoredVersion(
      manager,
      siteId,
      versionId,
      versionNumber,
    );
    if (clearedLiveSelection)
      await takeRestoredSiteOffline(manager, accountId, siteId);
    await releaseSnapshotFiles(manager, { accountId, siteId }, [versionId]);
  }
}
