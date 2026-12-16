import { IsNull, Not, type EntityManager } from "typeorm";
import { draftLinks } from "./draft-links.js";
import { siteVersions } from "./site-version.js";

export async function invalidateRestoredPrivateLinks(manager: EntityManager) {
  await manager
    .getRepository(draftLinks)
    .update({ activeSiteId: Not(IsNull()) }, { activeSiteId: null });
  await manager
    .getRepository(siteVersions)
    .update({ previewRevoked: false }, { previewRevoked: true });
}
