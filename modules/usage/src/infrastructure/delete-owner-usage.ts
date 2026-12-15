import { In, type EntityManager } from "typeorm";
import { customerUsageHours } from "./customer-usage.js";
import { usageReportBuckets } from "./customer-usage-report.js";
import { mcpTrafficNotices } from "./mcp-traffic-notice.js";
import { siteAddressLimits } from "./site-address-limit.js";
import { storageLimits } from "./storage-capacity.js";
import { storageNotices } from "./storage-notice.js";
import {
  trafficMonths,
  trafficPolicies,
  trafficTransfers,
} from "./traffic-accounting.js";
import { trafficNotices } from "./traffic-notices.js";

export async function deleteOwnerUsage(
  manager: EntityManager,
  accountId: string,
  siteIds: string[],
  tokenIds: string[],
) {
  const scope = [
    { scope: "account" as const, ownerId: accountId },
    { scope: "site" as const, ownerId: In(siteIds) },
  ];
  await manager.getRepository(trafficTransfers).delete({ accountId });
  await manager.getRepository(customerUsageHours).delete({ accountId });
  await manager.getRepository(usageReportBuckets).delete({ accountId });
  await manager.getRepository(trafficNotices).delete({ accountId });
  await manager.getRepository(storageNotices).delete({ accountId });
  await manager
    .getRepository(mcpTrafficNotices)
    .delete({ tokenId: In(tokenIds) });
  await manager.getRepository(trafficMonths).delete(scope);
  await manager.getRepository(trafficPolicies).delete(scope);
  await manager.getRepository(storageLimits).delete(scope);
  await manager.getRepository(siteAddressLimits).delete({ scope: accountId });
}
