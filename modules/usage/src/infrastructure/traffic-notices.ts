import { EntitySchema, IsNull, type EntityManager } from "typeorm";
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
  deliveryPreparedAt: Date | null;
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
    deliveryPreparedAt: {
      name: "delivery_prepared_at",
      type: "timestamptz",
      nullable: true,
    },
  },
  indices: [
    {
      name: "ix_usage_traffic_notice_account_month",
      columns: ["accountId", "month"],
    },
    {
      name: "ix_usage_traffic_notice_delivery",
      columns: ["deliveryPreparedAt", "occurredAt"],
    },
  ],
});

export async function prepareTrafficNoticeDelivery(
  manager: EntityManager,
  now: Date,
  prepare: (
    transaction: EntityManager,
    notice: TrafficNoticeRow,
  ) => Promise<void>,
) {
  return manager.transaction(async (transaction) => {
    const repository = transaction.getRepository(trafficNotices);
    const next = await repository.findOne({
      where: { deliveryPreparedAt: IsNull() },
      order: {
        occurredAt: "ASC",
        accountId: "ASC",
        scope: "ASC",
        ownerId: "ASC",
        month: "ASC",
        threshold: "ASC",
      },
      lock: { mode: "pessimistic_write", onLocked: "skip_locked" },
    });
    if (!next) return false;
    const { accountId, scope, ownerId, month, threshold } = next;
    await prepare(transaction, next);
    await repository.update(
      { accountId, scope, ownerId, month, threshold },
      { deliveryPreparedAt: now },
    );
    return true;
  });
}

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
