import { Sites1765756806100 } from "./infrastructure/1765756806100-sites.js";
import { SiteLifecycle1765756806500 } from "./infrastructure/1765756806500-site-lifecycle.js";
import { SiteIndexing1765756806650 } from "./infrastructure/1765756806650-site-indexing.js";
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
  lockOwnedActiveSite,
  readDraftDeliverySite,
  readSiteAccountId,
  readActiveSiteAddress,
  setOwnedSiteOnline,
  takeOwnedSitesOffline,
  setSiteLiveIndexing,
} from "./infrastructure/site-schema.js";
export {
  deleteOwnerSites,
  finalizeSiteDeletion,
  PostgresSitePurge,
} from "./infrastructure/postgres-site-purge.js";
export {
  listOwnedSites,
  PostgresSiteTrash,
} from "./infrastructure/postgres-site-trash.js";

export const sitesPersistence = {
  entities: [sites, hostnameClaims, siteAddressChanges],
  migrations: [
    Sites1765756806100,
    SiteLifecycle1765756806500,
    SiteIndexing1765756806650,
  ],
};
