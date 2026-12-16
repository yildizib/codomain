import type { EntityManager } from "typeorm";
import { publishingSites } from "./publishing-site.js";
import { readPublishingSite, siteVersions } from "./site-version.js";

export async function removeRestoredVersion(
  manager: EntityManager,
  siteId: string,
  versionId: string,
  versionNumber: number,
) {
  const versions = manager.getRepository(siteVersions);
  const version = await versions.findOneBy({ id: versionId });
  if (
    version &&
    (version.siteId !== siteId || version.number !== versionNumber)
  ) {
    throw new Error(
      "A deleted version does not match its restored site and number.",
    );
  }
  const state = await readPublishingSite(manager, siteId);
  const clearedLiveSelection = state.liveVersionId === versionId;
  await manager.getRepository(publishingSites).upsert(
    {
      ...state,
      lastVersionNumber: Math.max(state.lastVersionNumber, versionNumber),
      liveVersionId: clearedLiveSelection ? null : state.liveVersionId,
    },
    ["siteId"],
  );
  await versions.delete({ id: versionId, siteId });
  return { clearedLiveSelection };
}
