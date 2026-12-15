import { randomUUID } from "node:crypto";
import {
  EntitySchema,
  LessThanOrEqual,
  MoreThanOrEqual,
  type EntityManager,
} from "typeorm";
import { crossedStorageThresholds } from "../domain/storage-thresholds.js";
import type { TrafficThreshold } from "../domain/traffic-thresholds.js";

export interface StorageNoticeRow {
  id: string;
  accountId: string;
  siteId: string | null;
  threshold: TrafficThreshold;
  usedBytes: string;
  limitBytes: string;
  occurredAt: Date;
}
export const storageNotices = new EntitySchema<StorageNoticeRow>({
  name: "StorageNotice",
  tableName: "usage_storage_notice",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    siteId: { name: "site_id", type: "uuid", nullable: true },
    threshold: { type: "smallint" },
    usedBytes: { name: "used_bytes", type: "varchar", length: 20 },
    limitBytes: { name: "limit_bytes", type: "varchar", length: 20 },
    occurredAt: { name: "occurred_at", type: "timestamptz" },
  },
  indices: [
    {
      name: "ix_storage_notice_owner_time",
      columns: ["accountId", "occurredAt"],
    },
  ],
});

export async function recordStorageCrossings(
  manager: EntityManager,
  scope: { accountId: string; siteId: string },
  usage: {
    accountUsed: number;
    siteUsed: number;
    growth: { account: number; site: number };
  },
  limits: { accountBytes: number; siteBytes: number | null },
  now: Date,
) {
  const records = [
    {
      siteId: null,
      before: usage.accountUsed,
      after: usage.accountUsed + usage.growth.account,
      limit: limits.accountBytes,
    },
    {
      siteId: scope.siteId,
      before: usage.siteUsed,
      after: usage.siteUsed + usage.growth.site,
      limit: limits.siteBytes,
    },
  ].flatMap(({ siteId, before, after, limit }) =>
    limit === null
      ? []
      : crossedStorageThresholds(before, after, limit).map((threshold) => ({
          id: randomUUID(),
          accountId: scope.accountId,
          siteId,
          threshold,
          usedBytes: String(after),
          limitBytes: String(limit),
          occurredAt: now,
        })),
  );
  if (records.length)
    await manager.getRepository(storageNotices).insert(records);
  return records;
}

export function readRecentStorageNotices(
  manager: EntityManager,
  accountId: string,
  now: Date,
) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  return manager.getRepository(storageNotices).find({
    where: { accountId, occurredAt: MoreThanOrEqual(start) },
    order: { occurredAt: "ASC", id: "ASC" },
  });
}

export async function pruneStorageNotices(manager: EntityManager, now: Date) {
  const cutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  await manager
    .getRepository(storageNotices)
    .delete({ occurredAt: LessThanOrEqual(cutoff) });
}
