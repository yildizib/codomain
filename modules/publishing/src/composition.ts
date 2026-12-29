import { DraftLinks1765756806600 } from "./infrastructure/migrations/1765756806600-draft-links.js";
import { draftLinks, rotateDraftLink } from "./infrastructure/draft-links.js";
import { SiteVersions1765756806610 } from "./infrastructure/migrations/1765756806610-site-versions.js";
import { VersionRetention1765756806630 } from "./infrastructure/migrations/1765756806630-version-retention.js";
import { SeoReports1765756806640 } from "./infrastructure/migrations/1765756806640-seo-reports.js";
import { seoReports } from "./infrastructure/seo-report.js";
import { retiredSites } from "./infrastructure/retired-site.js";
import { RetiredSite1765756807100 } from "./infrastructure/migrations/1765756807100-retired-site.js";
import { versionLimits } from "./infrastructure/version-limit.js";
import { VersionLimit1765756807040 } from "./infrastructure/migrations/1765756807040-version-limit.js";
export { readLiveVersionNumbers } from "./infrastructure/admin-live-versions.js";
export {
  readVersionLimit,
  resolveVersionLimit,
  saveVersionLimit,
} from "./infrastructure/version-limit.js";
export {
  claimSeoReport,
  finishSeoReport,
  readSeoReport,
  scheduleSeoReport,
  rescheduleRestoredSeoReports,
} from "./infrastructure/seo-report.js";
export { analyzeSeoPage } from "./infrastructure/analyze-html.js";
export { resolveCustomerRoute } from "./domain/customer-routes.js";
export {
  analyzeSeoSnapshot,
  validateSnapshotSitemap,
} from "./infrastructure/analyze-snapshot.js";
export { readSitemap } from "./infrastructure/read-sitemap.js";
export { publicPagePath, sitemapRoutesAreValid } from "./domain/seo-paths.js";
export {
  issueVersionPreview,
  readSeoVersion,
  readExportVersions,
} from "./infrastructure/site-version.js";
export {
  changePublication,
  clearLiveSelection,
} from "./infrastructure/change-publication.js";
import { publishingSites } from "./infrastructure/publishing-site.js";
import {
  siteVersions,
  rotateVersionPreviews,
} from "./infrastructure/site-version.js";
export {
  changeVersionLifecycle,
  listExpiredVersions,
  listSiteVersions,
} from "./infrastructure/version-lifecycle.js";
export { resetDraftVersion } from "./infrastructure/reset-draft.js";
export { readPublishingSite } from "./infrastructure/site-version.js";
export { readSiteVersionHeads } from "./infrastructure/site-version-heads.js";
export { invalidateRestoredPrivateLinks } from "./infrastructure/restore-private-links.js";
export { removeRestoredVersion } from "./infrastructure/restore-version-deletion.js";
export {
  readScopedRestoreVersions,
  replaceScopedRestoreVersions,
} from "./infrastructure/restore-site-versions.js";
export {
  insertScopedRestoreVersion,
  readScopedRestoreVersion,
  replaceScopedRestoreVersion,
} from "./infrastructure/restore-selected-version.js";
export {
  listRetiredVersionCounters,
  preserveVersionHighWaterMark,
  readRetiredVersionFloor,
  retireVersionCounter,
  readVersionHighWaterMarks,
} from "./infrastructure/restore-version-floor.js";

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
  deleteSiteDraftLinks,
  rotateDraftLink,
} from "./infrastructure/draft-links.js";

export const publishingPersistence = {
  entities: [
    draftLinks,
    siteVersions,
    publishingSites,
    seoReports,
    versionLimits,
    retiredSites,
  ],
  migrations: [
    DraftLinks1765756806600,
    SiteVersions1765756806610,
    VersionRetention1765756806630,
    SeoReports1765756806640,
    VersionLimit1765756807040,
    RetiredSite1765756807100,
  ],
};
