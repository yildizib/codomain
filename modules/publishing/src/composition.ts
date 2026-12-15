import { DraftLinks1765756806600 } from "./infrastructure/1765756806600-draft-links.js";
import { draftLinks, rotateDraftLink } from "./infrastructure/draft-links.js";
import { SiteVersions1765756806610 } from "./infrastructure/1765756806610-site-versions.js";
import {
  siteVersions,
  rotateVersionPreviews,
} from "./infrastructure/site-version.js";

export const rotatePrivateLinks: typeof rotateDraftLink = async (
  manager,
  siteId,
  generation,
) => {
  await rotateDraftLink(manager, siteId, generation);
  await rotateVersionPreviews(manager, siteId, generation);
};

export {
  captureSiteVersion,
  readPreview,
  revokePreview,
} from "./infrastructure/site-version.js";

export {
  draftPathCandidates,
  draftUrl,
  parseDraftHostname,
} from "./domain/draft-delivery.js";
export {
  ensureDraftLink,
  readActiveDraftLink,
  revokeDraftLink,
  rotateDraftLink,
} from "./infrastructure/draft-links.js";

export const publishingPersistence = {
  entities: [draftLinks, siteVersions],
  migrations: [DraftLinks1765756806600, SiteVersions1765756806610],
};
