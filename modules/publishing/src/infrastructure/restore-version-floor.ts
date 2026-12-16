import type { EntityManager } from "typeorm";
import { publishingSites } from "./publishing-site.js";
import { readPublishingSite, siteVersions } from "./site-version.js";

export async function readVersionHighWaterMarks(manager: EntityManager) {
  const floors = new Map<string, number>();
  for (const { siteId, lastVersionNumber } of await manager
    .getRepository(publishingSites)
    .find({
      select: { siteId: true, lastVersionNumber: true },
    })) {
    if (lastVersionNumber > 0) floors.set(siteId, lastVersionNumber);
  }
  for (const { siteId, number } of await manager
    .getRepository(siteVersions)
    .find({
      select: { id: true, siteId: true, number: true },
    })) {
    if (number > (floors.get(siteId) ?? 0)) floors.set(siteId, number);
  }
  return floors;
}

export async function preserveVersionHighWaterMark(
  manager: EntityManager,
  siteId: string,
  floor: number,
) {
  const restored = await readPublishingSite(manager, siteId);
  if (restored.lastVersionNumber < floor) {
    await manager
      .getRepository(publishingSites)
      .upsert({ ...restored, lastVersionNumber: floor }, ["siteId"]);
  }
}
