import { Sites1765756806100 } from "./infrastructure/migrations/1765756806100-sites.js";
import { SiteLifecycle1765756806500 } from "./infrastructure/migrations/1765756806500-site-lifecycle.js";
import { SiteIndexing1765756806650 } from "./infrastructure/migrations/1765756806650-site-indexing.js";
import { SiteSuspension1765756806910 } from "./infrastructure/migrations/1765756806910-site-suspension.js";
import { AdministratorSiteDeletion1765756806980 } from "./infrastructure/migrations/1765756806980-administrator-site-deletion.js";
import { OwnerDeletionDelivery1765756807060 } from "./infrastructure/migrations/1765756807060-owner-deletion-delivery.js";
import {
  hostnameClaims,
  siteAddressChanges,
  sites,
} from "./infrastructure/site-schema.js";

export { PostgresSiteAllocation } from "./infrastructure/postgres-site-allocation.js";
export {
  createSiteCommands,
  readPlatformAddresses,
} from "./infrastructure/site-commands.js";
export { PostgresSiteAddress } from "./infrastructure/postgres-site-address.js";
export {
  lockDraftLinkSite,
  lockDeliverySite,
  lockOwnedActiveSite,
  lockSiteForSuspension,
  saveSiteSuspension,
  saveAdministratorSiteDeletion,
  pendingSiteSuspensionCleanup,
  ownedSitesForSuspensionCleanup,
  finishSiteSuspensionCleanup,
  readDraftDeliverySite,
  readSiteLinkGenerations,
  readSiteAccountId,
  takeRestoredSiteOffline,
  readActiveSiteAddress,
  setOwnedSiteOnline,
  takeOwnedSitesOffline,
  setSiteLiveIndexing,
} from "./infrastructure/site-schema.js";
export {
  deleteOwnerSites,
  finalizeSiteDeletion,
  removeRestoredSite,
  PostgresSitePurge,
} from "./infrastructure/postgres-site-purge.js";
export {
  readScopedRestoreSite,
  replaceScopedRestoreSites,
} from "./infrastructure/restore-site.js";
export {
  countAdminSites,
  listAdminSites,
} from "./infrastructure/admin-sites.js";
export {
  listOwnedSites,
  readAnnouncementSiteCounts,
  PostgresSiteTrash,
} from "./infrastructure/postgres-site-trash.js";

export const sitesPersistence = {
  entities: [sites, hostnameClaims, siteAddressChanges],
  migrations: [
    Sites1765756806100,
    SiteLifecycle1765756806500,
    SiteIndexing1765756806650,
    SiteSuspension1765756806910,
    AdministratorSiteDeletion1765756806980,
    OwnerDeletionDelivery1765756807060,
  ],
};
