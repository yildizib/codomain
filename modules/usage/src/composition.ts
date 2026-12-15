import { SiteCapacity1765756806000 } from "./infrastructure/1765756806000-site-capacity.js";
import { siteCapacity, siteLimit } from "./infrastructure/site-capacity.js";

export { lockSiteCapacity } from "./infrastructure/site-capacity.js";

export const usagePersistence = {
  entities: [siteCapacity, siteLimit],
  migrations: [SiteCapacity1765756806000],
};
