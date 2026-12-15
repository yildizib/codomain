import { SiteCapacity1765756806000 } from "./infrastructure/1765756806000-site-capacity.js";
import { SiteAddressLimit1765756806510 } from "./infrastructure/1765756806510-site-address-limit.js";
import { siteAddressLimits } from "./infrastructure/site-address-limit.js";
import { siteCapacity, siteLimit } from "./infrastructure/site-capacity.js";

export { lockSiteCapacity } from "./infrastructure/site-capacity.js";
export { readSiteAddressChangeLimit } from "./infrastructure/site-address-limit.js";
export { RedisMcpAdmission } from "./infrastructure/mcp-admission.js";

export const usagePersistence = {
  entities: [siteCapacity, siteLimit, siteAddressLimits],
  migrations: [SiteCapacity1765756806000, SiteAddressLimit1765756806510],
};
