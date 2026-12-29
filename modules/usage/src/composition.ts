import { SiteCapacity1765756806000 } from "./infrastructure/migrations/1765756806000-site-capacity.js";
import { SiteAddressLimit1765756806510 } from "./infrastructure/migrations/1765756806510-site-address-limit.js";
import { siteAddressLimits } from "./infrastructure/site-address-limit.js";
import { siteCapacity, siteLimit } from "./infrastructure/site-capacity.js";
import { StorageLimits1765756806580 } from "./infrastructure/migrations/1765756806580-storage-limits.js";
import { storageLimits } from "./infrastructure/storage-capacity.js";
import { TrafficAccounting1765756806660 } from "./infrastructure/migrations/1765756806660-traffic-accounting.js";
import { CustomerUsage1765756806670 } from "./infrastructure/migrations/1765756806670-customer-usage.js";
import { UsageReport1765756806680 } from "./infrastructure/migrations/1765756806680-usage-report.js";
import { TrafficNotice1765756806690 } from "./infrastructure/migrations/1765756806690-traffic-notice.js";
import { trafficNotices } from "./infrastructure/traffic-notices.js";
import { TrafficNoticeDelivery1765756806730 } from "./infrastructure/migrations/1765756806730-traffic-notice-delivery.js";
import { McpTrafficNotice1765756806740 } from "./infrastructure/migrations/1765756806740-mcp-traffic-notice.js";
import { mcpTrafficNotices } from "./infrastructure/mcp-traffic-notice.js";
import { StorageNotice1765756806760 } from "./infrastructure/migrations/1765756806760-storage-notice.js";
import { storageNotices } from "./infrastructure/storage-notice.js";
export {
  recordStorageCrossings,
  readRecentStorageNotices,
  pruneStorageNotices,
} from "./infrastructure/storage-notice.js";
export {
  claimMcpStorageNotices,
  claimMcpTrafficNotices,
  pruneMcpTrafficNotices,
} from "./infrastructure/mcp-traffic-notice.js";
export { prepareTrafficNoticeDelivery } from "./infrastructure/traffic-notices.js";
export { deleteOwnerUsage } from "./infrastructure/delete-owner-usage.js";
import { customerUsageHours } from "./infrastructure/customer-usage.js";
import {
  usageRefreshState,
  usageReportBuckets,
} from "./infrastructure/customer-usage-report.js";
import {
  trafficMonths,
  trafficPolicies,
  trafficTransfers,
} from "./infrastructure/traffic-accounting.js";
export {
  admitTraffic,
  closeTraffic,
  confirmTraffic,
  currentTrafficQuota,
  readSiteTrafficMonths,
  grantTrafficTopUp,
  readAdminTraffic,
  pruneIdleTrafficTransfers,
  scheduleTrafficPolicy,
  scheduleSiteTrafficLimit,
} from "./infrastructure/traffic-accounting.js";

export {
  lockAccountCapacity,
  lockExistingAccountCapacity,
  lockSiteCapacity,
  resolveSiteSlotLimit,
  saveSiteCapacityLimit,
} from "./infrastructure/site-capacity.js";
export {
  readSiteAddressChangeLimit,
  resolveSiteAddressChangeLimit,
  saveSiteAddressChangeLimit,
} from "./infrastructure/site-address-limit.js";
export { RedisMcpAdmission } from "./infrastructure/mcp-admission.js";
import { mcpAdmissionPolicies } from "./infrastructure/mcp-admission-policy.js";
import { McpAdmissionPolicy1765756807050 } from "./infrastructure/migrations/1765756807050-mcp-admission-policy.js";
export {
  deleteOwnerMcpAdmissionPolicy,
  readMcpAdmissionLimits,
  saveMcpAdmissionLimit,
} from "./infrastructure/mcp-admission-policy.js";
export {
  lockStorageCapacity,
  readStorageLimits,
  resolveStorageLimits,
  saveAccountStorageLimit,
} from "./infrastructure/storage-capacity.js";
export { usageRefreshIntervalMs } from "./domain/usage-report.js";
export {
  readAuthorizedCustomerUsage,
  readCustomerUsageReport,
  readExportUsage,
  refreshCustomerUsage,
} from "./infrastructure/customer-usage-report.js";

export const usagePersistence = {
  entities: [
    mcpAdmissionPolicies,
    siteCapacity,
    siteLimit,
    siteAddressLimits,
    storageLimits,
    trafficMonths,
    trafficPolicies,
    trafficTransfers,
    customerUsageHours,
    usageRefreshState,
    usageReportBuckets,
    trafficNotices,
    mcpTrafficNotices,
    storageNotices,
  ],
  migrations: [
    McpAdmissionPolicy1765756807050,
    SiteCapacity1765756806000,
    SiteAddressLimit1765756806510,
    StorageLimits1765756806580,
    TrafficAccounting1765756806660,
    CustomerUsage1765756806670,
    UsageReport1765756806680,
    TrafficNotice1765756806690,
    TrafficNoticeDelivery1765756806730,
    McpTrafficNotice1765756806740,
    StorageNotice1765756806760,
  ],
};
