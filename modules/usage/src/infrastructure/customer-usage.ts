import { EntitySchema, type EntityManager } from "typeorm";
import type { TrafficSurface } from "../domain/traffic.js";

export interface CustomerUsageScope {
  accountId: string;
  siteId: string;
  surface: TrafficSurface;
}

interface CustomerUsageBucket extends CustomerUsageScope {
  hour: Date;
}

export interface CustomerUsageHourRow extends CustomerUsageBucket {
  requests: string;
  pageViews: string;
  confirmedBytes: string;
}

export const customerUsageHours = new EntitySchema<CustomerUsageHourRow>({
  name: "CustomerUsageHour",
  tableName: "usage_customer_hour",
  columns: {
    accountId: { name: "account_id", type: "uuid", primary: true },
    siteId: { name: "site_id", type: "uuid", primary: true },
    hour: { type: "timestamptz", primary: true },
    surface: { type: "varchar", primary: true },
    requests: { type: "bigint", default: 0 },
    pageViews: { name: "page_views", type: "bigint", default: 0 },
    confirmedBytes: { name: "confirmed_bytes", type: "bigint", default: 0 },
  },
  indices: [{ name: "ix_usage_customer_hour_hour", columns: ["hour"] }],
});

export async function recordCustomerRequest(
  manager: EntityManager,
  scope: CustomerUsageScope,
  now: Date,
): Promise<Date> {
  const hour = new Date(now);
  hour.setUTCMinutes(0, 0, 0);
  const bucket = { ...scope, hour };
  const hours = manager.getRepository(customerUsageHours);
  await hours.createQueryBuilder().insert().values(bucket).orIgnore().execute();
  await hours.increment(bucket, "requests", 1);
  return hour;
}

export async function incrementCustomerUsage(
  manager: EntityManager,
  receipt: CustomerUsageScope & { usageHour: Date | null },
  field: "pageViews" | "confirmedBytes",
  amount: string,
) {
  // In-flight receipts created before the migration have no hourly attribution.
  const { accountId, siteId, surface, usageHour: hour } = receipt;
  if (hour === null) return;
  await manager
    .getRepository(customerUsageHours)
    .increment({ accountId, siteId, surface, hour }, field, amount);
}
