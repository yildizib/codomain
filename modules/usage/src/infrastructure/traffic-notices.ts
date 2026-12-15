import { EntitySchema, type EntityManager } from "typeorm";
import { utcTrafficMonth } from "../domain/traffic.js";
import type { TrafficThreshold } from "../domain/traffic-thresholds.js";

export interface TrafficNoticeRow {
  accountId: string;
  scope: "account" | "site";
  ownerId: string;
  month: string;
  threshold: TrafficThreshold;
  usedBytes: string;
  limitBytes: string;
  occurredAt: Date;
}
export const trafficNotices = new EntitySchema<TrafficNoticeRow>({
  name: "TrafficNotice",
  tableName: "usage_traffic_notice",
  columns: {
    accountId: { name: "account_id", type: "uuid", primary: true },
    scope: { type: "varchar", primary: true },
    ownerId: { name: "owner_id", type: "uuid", primary: true },
    month: { type: "varchar", length: 7, primary: true },
    threshold: { type: "smallint", primary: true },
    usedBytes: { name: "used_bytes", type: "varchar", length: 20 },
    limitBytes: { name: "limit_bytes", type: "varchar", length: 20 },
    occurredAt: { name: "occurred_at", type: "timestamptz" },
  },
  indices: [
    {
      name: "ix_usage_traffic_notice_account_month",
      columns: ["accountId", "month"],
    },
  ],
});

export async function readTrafficNotices(
  manager: EntityManager,
  accountId: string,
  now: Date,
  siteId?: string,
) {
  const month = utcTrafficMonth(now);
  const rows = await manager.getRepository(trafficNotices).find({
    where: siteId
      ? [
          { accountId, month, scope: "site", ownerId: siteId },
          { accountId, month, scope: "account", ownerId: accountId },
        ]
      : { accountId, month },
    order: {
      occurredAt: "ASC",
      scope: "ASC",
      ownerId: "ASC",
      threshold: "ASC",
    },
  });
  return rows.map(
    ({
      scope,
      ownerId,
      threshold,
      month: period,
      usedBytes,
      limitBytes,
      occurredAt,
    }) => ({
      scope: scope === "account" ? ("pool" as const) : ("site" as const),
      siteId: scope === "site" ? ownerId : null,
      threshold,
      month: period,
      usedBytes,
      limitBytes,
      occurredAt: occurredAt.toISOString(),
    }),
  );
}
