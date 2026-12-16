import {
  And,
  EntitySchema,
  LessThan,
  LessThanOrEqual,
  MoreThanOrEqual,
  type EntityManager,
} from "typeorm";
import {
  usageCounters,
  usagePeriods,
  usagePeriodStart,
  usageRefreshIntervalMs,
  usageRetentionStarts,
  type UsagePeriod,
  type UsageTotals,
} from "../domain/usage-report.js";
import type { TrafficSurface } from "../domain/traffic.js";
import {
  customerUsageHours,
  type CustomerUsageHourRow,
} from "./customer-usage.js";
import { trafficTransfers } from "./traffic-accounting.js";
import { readTrafficNotices } from "./traffic-notices.js";

interface UsageReportKey {
  accountId: string;
  ownerId: string;
  scope: "account" | "site";
  surface: TrafficSurface;
  period: UsagePeriod;
  start: Date;
}

export interface UsageReportRow extends UsageReportKey, UsageTotals {}
export interface UsageRefreshRow {
  id: string;
  refreshedAt: Date | null;
}

const refreshId = "customer";

export const usageReportBuckets = new EntitySchema<UsageReportRow>({
  name: "UsageReportBucket",
  tableName: "usage_report_bucket",
  columns: {
    accountId: { name: "account_id", type: "uuid", primary: true },
    scope: { type: "varchar", primary: true },
    ownerId: { name: "owner_id", type: "uuid", primary: true },
    period: { type: "varchar", primary: true },
    start: { name: "period_start", type: "timestamptz", primary: true },
    surface: { type: "varchar", primary: true },
    requests: { type: "bigint" },
    pageViews: { name: "page_views", type: "bigint" },
    confirmedBytes: { name: "confirmed_bytes", type: "bigint" },
  },
  indices: [
    { name: "ix_usage_report_retention", columns: ["period", "start"] },
  ],
});

export const usageRefreshState = new EntitySchema<UsageRefreshRow>({
  name: "UsageRefreshState",
  tableName: "usage_refresh_state",
  columns: {
    id: { type: "varchar", primary: true },
    refreshedAt: { name: "refreshed_at", type: "timestamptz", nullable: true },
  },
});

function totalsOf({
  requests,
  pageViews,
  confirmedBytes,
}: UsageTotals): UsageTotals {
  return { requests, pageViews, confirmedBytes };
}

function sourceKey({ accountId, siteId, surface, hour }: CustomerUsageHourRow) {
  return { accountId, siteId, surface, hour };
}

function sourceIdentity(key: ReturnType<typeof sourceKey>): string {
  return JSON.stringify([key.accountId, key.siteId, key.surface, key.hour]);
}

type UsageDelta = Record<keyof UsageTotals, bigint>;

function reportChanges(
  rows: CustomerUsageHourRow[],
  retainFrom: Record<UsagePeriod, Date>,
) {
  const changes = new Map<string, { key: UsageReportKey; delta: UsageDelta }>();
  for (const row of rows) {
    const scopes = [
      { scope: "account", ownerId: row.accountId },
      { scope: "site", ownerId: row.siteId },
    ] as const;
    for (const period of usagePeriods) {
      const start = usagePeriodStart(row.hour, period);
      if (start < retainFrom[period]) continue;
      for (const scope of scopes) {
        const key = {
          ...scope,
          accountId: row.accountId,
          surface: row.surface,
          period,
          start,
        };
        const id = JSON.stringify([
          key.accountId,
          key.ownerId,
          key.scope,
          key.surface,
          period,
          start,
        ]);
        const change = changes.get(id) ?? {
          key,
          delta: { requests: 0n, pageViews: 0n, confirmedBytes: 0n },
        };
        for (const metric of usageCounters)
          change.delta[metric] +=
            BigInt(row[metric]) - BigInt(row.published?.[metric] ?? "0");
        changes.set(id, change);
      }
    }
  }
  return changes.values();
}

async function prunePublishedHours(manager: EntityManager, cutoff: Date) {
  const hours = manager.getRepository(customerUsageHours);
  const expired = await hours.findBy({
    hour: LessThan(cutoff),
    reportPending: false,
  });
  if (expired.length === 0) return;
  // Active receipts may still confirm more bytes in their original admission hour.
  const active = await manager
    .getRepository(trafficTransfers)
    .findBy({ usageHour: LessThan(cutoff) });
  const retained = new Set(
    active.flatMap(({ usageHour, ...receipt }) =>
      usageHour ? [sourceIdentity({ ...receipt, hour: usageHour })] : [],
    ),
  );
  for (const row of expired) {
    const key = sourceKey(row);
    if (!retained.has(sourceIdentity(key)))
      await hours.delete({ ...key, reportPending: false });
  }
}

export function refreshCustomerUsage(manager: EntityManager, now: Date) {
  const slot =
    Math.floor(now.getTime() / usageRefreshIntervalMs) * usageRefreshIntervalMs;
  return manager.transaction(async (transaction) => {
    const state = transaction.getRepository(usageRefreshState);
    await state
      .createQueryBuilder()
      .insert()
      .values({ id: refreshId })
      .orIgnore()
      .execute();
    const where = { id: refreshId };
    const { refreshedAt } = await state.findOneOrFail({
      where,
      lock: { mode: "pessimistic_write" },
    });
    if (refreshedAt && refreshedAt.getTime() >= slot) return false;

    const retainFrom = usageRetentionStarts(now);
    const buckets = transaction.getRepository(usageReportBuckets);
    const hours = transaction.getRepository(customerUsageHours);
    const pending = await hours.findBy({
      reportPending: true,
      hour: LessThanOrEqual(usagePeriodStart(now, "hour")),
    });
    for (const { key, delta } of reportChanges(pending, retainFrom)) {
      const before = await buckets.findOneBy(key);
      const totals: UsageTotals = {
        requests: "0",
        pageViews: "0",
        confirmedBytes: "0",
      };
      for (const metric of usageCounters)
        totals[metric] = (
          BigInt(before?.[metric] ?? "0") + delta[metric]
        ).toString();
      await buckets.upsert({ ...key, ...totals }, [
        "accountId",
        "scope",
        "ownerId",
        "period",
        "start",
        "surface",
      ]);
    }
    for (const row of pending) {
      const key = sourceKey(row);
      const published = totalsOf(row);
      await hours.update(key, { published });
      // A concurrent capture after the snapshot remains pending for the next refresh.
      await hours.update({ ...key, ...published }, { reportPending: false });
    }
    for (const period of usagePeriods)
      await buckets.delete({ period, start: LessThan(retainFrom[period]) });
    await prunePublishedHours(transaction, retainFrom.hour);
    await state.update(where, { refreshedAt: now });
    return true;
  });
}

interface UsageReportSelection {
  accountId: string;
  siteId?: string | undefined;
  period: UsagePeriod;
  from: Date;
  until: Date;
  surface?: TrafficSurface | undefined;
}

async function readUsageSnapshot(
  manager: EntityManager,
  query: UsageReportSelection,
) {
  const state = await manager
    .getRepository(usageRefreshState)
    .findOneBy({ id: refreshId });
  const buckets = await manager.getRepository(usageReportBuckets).find({
    where: {
      accountId: query.accountId,
      ownerId: query.siteId ?? query.accountId,
      scope: query.siteId ? "site" : "account",
      period: query.period,
      start: And(MoreThanOrEqual(query.from), LessThan(query.until)),
      ...(query.surface && { surface: query.surface }),
    },
    order: { start: "ASC", surface: "ASC" },
  });
  return { refreshedAt: state?.refreshedAt ?? null, buckets };
}

export function readCustomerUsageReport(
  manager: EntityManager,
  query: UsageReportSelection,
) {
  return manager.transaction("REPEATABLE READ", (transaction) =>
    readUsageSnapshot(transaction, query),
  );
}

export function readExportUsage(manager: EntityManager, accountId: string) {
  return manager.getRepository(usageReportBuckets).find({
    where: { accountId, scope: "site" },
    order: { start: "ASC", surface: "ASC", ownerId: "ASC", period: "ASC" },
  });
}

export function readAuthorizedCustomerUsage(
  manager: EntityManager,
  accountId: string,
  query: Omit<UsageReportSelection, "accountId" | "from" | "until"> & {
    from: string;
    until: string;
  },
  authorize: (transaction: EntityManager) => Promise<boolean>,
) {
  return manager.transaction("REPEATABLE READ", async (transaction) => {
    if (!(await authorize(transaction))) return undefined;
    const { refreshedAt, buckets } = await readUsageSnapshot(transaction, {
      ...query,
      accountId,
      from: new Date(query.from),
      until: new Date(query.until),
    });
    const totals = { requests: 0n, pageViews: 0n, confirmedBytes: 0n };
    for (const bucket of buckets)
      for (const metric of usageCounters)
        totals[metric] += BigInt(bucket[metric]);
    return {
      refreshedAt: refreshedAt?.toISOString() ?? null,
      totals: {
        requests: totals.requests.toString(),
        pageViews: totals.pageViews.toString(),
        confirmedBytes: totals.confirmedBytes.toString(),
      },
      buckets: buckets.map(({ start, surface, ...row }) => ({
        start: start.toISOString(),
        surface,
        ...totalsOf(row),
      })),
      trafficNotices: await readTrafficNotices(
        transaction,
        accountId,
        new Date(),
        query.siteId,
      ),
    };
  });
}
