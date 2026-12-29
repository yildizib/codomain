import { In, IsNull, type EntityManager } from "typeorm";
import { publishingSites } from "./publishing-site.js";
import { siteVersions } from "./site-version.js";

export interface SiteVersionHeads {
  live: number | null;
  preview: number | null;
}

// A preview is active only while it is not revoked, its version is not in
// trash and it was issued for the site's current link generation, matching
// what `readPreview` serves.
export async function readSiteVersionHeads(
  manager: EntityManager,
  sites: ReadonlyArray<{ id: string; generation: number }>,
) {
  const heads = new Map<string, SiteVersionHeads>(
    sites.map(({ id }) => [id, { live: null, preview: null }]),
  );
  if (sites.length === 0) return heads;
  const siteIds = sites.map(({ id }) => id);
  const states = await manager.getRepository(publishingSites).find({
    where: { siteId: In(siteIds) },
    select: { siteId: true, liveVersionId: true },
  });
  const versions = manager.getRepository(siteVersions);
  const liveIds = states.flatMap(({ liveVersionId }) =>
    liveVersionId ? [liveVersionId] : [],
  );
  const liveVersions = liveIds.length
    ? await versions.find({
        where: { id: In(liveIds) },
        select: { id: true, siteId: true, number: true },
      })
    : [];
  for (const { siteId, liveVersionId } of states) {
    const version = liveVersions.find(({ id }) => id === liveVersionId);
    const head = heads.get(siteId);
    if (head && version?.siteId === siteId) head.live = version.number;
  }
  const generations = new Map(
    sites.map(({ id, generation }) => [id, generation]),
  );
  const previews = await versions.find({
    where: {
      siteId: In(siteIds),
      previewRevoked: false,
      trashExpiresAt: IsNull(),
    },
    select: { siteId: true, number: true, previewGeneration: true },
  });
  for (const { siteId, number, previewGeneration } of previews) {
    const head = heads.get(siteId);
    if (
      head &&
      previewGeneration === generations.get(siteId) &&
      number > (head.preview ?? 0)
    )
      head.preview = number;
  }
  return heads;
}
