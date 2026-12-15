import { Sites1765756806100 } from "./infrastructure/1765756806100-sites.js";
import { hostnameClaims, sites } from "./infrastructure/site-schema.js";

export { PostgresSiteAllocation } from "./infrastructure/postgres-site-allocation.js";

export const sitesPersistence = {
  entities: [sites, hostnameClaims],
  migrations: [Sites1765756806100],
};
