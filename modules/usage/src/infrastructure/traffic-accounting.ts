import { randomUUID } from "node:crypto";
import {
  EntitySchema,
  In,
  LessThan,
  LessThanOrEqual,
  type EntityManager,
} from "typeorm";
import {
  defaultSiteTrafficBytes,
  nextUtcTrafficMonth,
  trafficIsExhausted,
  utcTrafficMonth,
  type TrafficModel,
  type TrafficSurface,
} from "../domain/traffic.js";
import { newlyReachedTrafficThresholds } from "../domain/traffic-thresholds.js";
import { trafficNotices } from "./traffic-notices.js";
import {
  incrementCustomerUsage,
  recordCustomerRequest,
  type CustomerUsageScope,
} from "./customer-usage.js";

type TrafficScope = "account" | "site";
const globalTrafficOwner = "00000000-0000-0000-0000-000000000000";
const maxTrafficBytes = 9_223_372_036_854_775_807n;
export interface TrafficMonthRow {
  scope: TrafficScope;
  ownerId: string;
  month: string;
  confirmedBytes: string;
  topUpBytes: string;
  notifiedThrough: number;
}
export interface TrafficPolicyRow {
  scope: TrafficScope | "global";
  ownerId: string;
  month: string;
  model: TrafficModel | null;
  siteLimit: string | null;
  poolLimit: string | null;
}
export interface TrafficTransferRow {
  id: string;
  accountId: string;
  siteId: string;
  month: string;
  surface: TrafficSurface;
  confirmedBytes: string;
  updatedAt: Date;
  usageHour: Date | null;
  noticeSiteLimit: string | null;
  noticePoolLimit: string | null;
}
export const trafficMonths = new EntitySchema<TrafficMonthRow>({
  name: "TrafficMonth",
  tableName: "usage_traffic_month",
  columns: {
    scope: { type: "varchar", primary: true },
    ownerId: { name: "owner_id", type: "uuid", primary: true },
    month: { type: "varchar", length: 7, primary: true },
    confirmedBytes: { name: "confirmed_bytes", type: "bigint", default: 0 },
    topUpBytes: { name: "top_up_bytes", type: "bigint", default: 0 },
    notifiedThrough: { name: "notified_through", type: "smallint", default: 0 },
  },
});
export const trafficPolicies = new EntitySchema<TrafficPolicyRow>({
  name: "TrafficPolicy",
  tableName: "usage_traffic_policy",
  columns: {
    scope: { type: "varchar", primary: true },
    ownerId: { name: "owner_id", type: "uuid", primary: true },
    month: { type: "varchar", length: 7, primary: true },
    model: { type: "varchar", nullable: true },
    siteLimit: { name: "site_limit", type: "bigint", nullable: true },
    poolLimit: { name: "pool_limit", type: "bigint", nullable: true },
  },
});
export const trafficTransfers = new EntitySchema<TrafficTransferRow>({
  name: "TrafficTransfer",
  tableName: "usage_traffic_transfer",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    siteId: { name: "site_id", type: "uuid" },
    month: { type: "varchar", length: 7 },
    surface: { type: "varchar" },
    confirmedBytes: { name: "confirmed_bytes", type: "bigint", default: 0 },
    updatedAt: { name: "updated_at", type: "timestamptz", updateDate: true },
    usageHour: { name: "usage_hour", type: "timestamptz", nullable: true },
    noticeSiteLimit: {
      name: "notice_site_limit",
      type: "bigint",
      nullable: true,
    },
    noticePoolLimit: {
      name: "notice_pool_limit",
      type: "bigint",
      nullable: true,
    },
  },
  indices: [
    { name: "usage_traffic_transfer_updated_at", columns: ["updatedAt"] },
  ],
});

async function lockTrafficMonth(
  manager: EntityManager,
  scope: TrafficScope,
  ownerId: string,
  month: string,
) {
  const months = manager.getRepository(trafficMonths);
  const where = { scope, ownerId, month };
  await months.createQueryBuilder().insert().values(where).orIgnore().execute();
  return months.findOneOrFail({
    where,
    lock: { mode: "pessimistic_write" },
  });
}

type TrafficAdmission<T> =
  { status: "admitted"; transferId: T } | { status: "exhausted" };

type TrafficPolicyRead = Pick<
  TrafficPolicyRow,
  "model" | "siteLimit" | "poolLimit"
>;

function resolveTrafficPolicy(
  global: TrafficPolicyRead | null | undefined,
  account: TrafficPolicyRead | null | undefined,
  site: TrafficPolicyRead | null | undefined,
) {
  const poolLimit = account?.poolLimit ?? global?.poolLimit;
  return {
    siteLimitSource:
      site?.siteLimit != null
        ? ("site" as const)
        : account?.siteLimit != null
          ? ("account" as const)
          : ("default" as const),
    model: account?.model ?? global?.model ?? "independent",
    siteLimit: BigInt(
      site?.siteLimit ??
        account?.siteLimit ??
        global?.siteLimit ??
        defaultSiteTrafficBytes,
    ),
    poolLimit: poolLimit == null ? null : BigInt(poolLimit),
  };
}

async function readTrafficPolicy(
  manager: EntityManager,
  scope: { accountId: string; siteId: string },
  month: string,
) {
  const policies = manager.getRepository(trafficPolicies);
  const read = (kind: TrafficPolicyRow["scope"], ownerId: string) =>
    policies.findOne({
      where: { scope: kind, ownerId, month: LessThanOrEqual(month) },
      order: { month: "DESC" },
    });
  const global = await read("global", globalTrafficOwner);
  const account = await read("account", scope.accountId);
  const site = await read("site", scope.siteId);
  return resolveTrafficPolicy(global, account, site);
}

// Reads the effective monthly allowance of many sites without per-site queries.
export async function readSiteTrafficMonths(
  manager: EntityManager,
  accountId: string,
  siteIds: readonly string[],
  now: Date,
) {
  const result = new Map<
    string,
    { month: string; usedBytes: string; limitBytes: string | null }
  >();
  if (siteIds.length === 0) return result;
  const month = utcTrafficMonth(now);
  const effective = { month: LessThanOrEqual(month) };
  const rows = await manager.getRepository(trafficPolicies).find({
    where: [
      { scope: "global", ownerId: globalTrafficOwner, ...effective },
      { scope: "account", ownerId: accountId, ...effective },
      { scope: "site", ownerId: In([...siteIds]), ...effective },
    ],
    order: { month: "DESC" },
  });
  const newest = (scope: TrafficPolicyRow["scope"], ownerId: string) =>
    rows.find((row) => row.scope === scope && row.ownerId === ownerId);
  const usage = await manager.getRepository(trafficMonths).find({
    where: { scope: "site", ownerId: In([...siteIds]), month },
  });
  const global = newest("global", globalTrafficOwner);
  const account = newest("account", accountId);
  for (const siteId of siteIds) {
    const policy = resolveTrafficPolicy(
      global,
      account,
      newest("site", siteId),
    );
    const row = usage.find(({ ownerId }) => ownerId === siteId);
    result.set(siteId, {
      month,
      usedBytes: row?.confirmedBytes ?? "0",
      limitBytes:
        policy.model === "pool"
          ? null
          : (policy.siteLimit + BigInt(row?.topUpBytes ?? "0")).toString(),
    });
  }
  return result;
}

function trafficNoticeLimits(
  policy: Awaited<ReturnType<typeof readTrafficPolicy>>,
) {
  return {
    noticeSiteLimit:
      policy.model === "pool" ? null : policy.siteLimit.toString(),
    noticePoolLimit:
      policy.model === "independent"
        ? null
        : (policy.poolLimit?.toString() ?? null),
  };
}

export async function readAdminTraffic(
  manager: EntityManager,
  accountId: string,
  siteIds: readonly string[],
  now: Date,
) {
  const month = utcTrafficMonth(now);
  const accountPolicy = await readTrafficPolicy(
    manager,
    { accountId, siteId: accountId },
    month,
  );
  const rows =
    siteIds.length === 0
      ? []
      : await manager.getRepository(trafficMonths).find({
          where: { scope: "site", ownerId: In([...siteIds]), month },
        });
  const usage = new Map(rows.map((row) => [row.ownerId, row]));
  const sites = new Map<
    string,
    {
      usedBytes: bigint;
      topUpBytes: bigint;
      limitBytes: bigint | null;
      source: "site" | "account" | "default";
    }
  >();
  for (const siteId of siteIds) {
    const policy = await readTrafficPolicy(
      manager,
      { accountId, siteId },
      month,
    );
    const row = usage.get(siteId);
    const topUpBytes = BigInt(row?.topUpBytes ?? 0);
    sites.set(siteId, {
      usedBytes: BigInt(row?.confirmedBytes ?? 0),
      topUpBytes,
      limitBytes:
        policy.model === "pool" ? null : policy.siteLimit + topUpBytes,
      source: policy.siteLimitSource,
    });
  }
  return {
    month,
    account: {
      limitBytes: accountPolicy.siteLimit,
      source: accountPolicy.siteLimitSource,
    },
    sites,
  };
}

export async function currentTrafficQuota(
  manager: EntityManager,
  accountId: string,
  siteId: string | null,
  now: Date,
) {
  const month = utcTrafficMonth(now);
  const policy = await readTrafficPolicy(
    manager,
    { accountId, siteId: siteId ?? accountId },
    month,
  );
  const limits = trafficNoticeLimits(policy);
  const limit = siteId ? limits.noticeSiteLimit : limits.noticePoolLimit;
  if (limit === null) return undefined;
  const usage = await manager.getRepository(trafficMonths).findOneBy({
    scope: siteId ? "site" : "account",
    ownerId: siteId ?? accountId,
    month,
  });
  if (!usage) return undefined;
  return {
    usedBytes: usage.confirmedBytes,
    limitBytes: (BigInt(limit) + BigInt(usage.topUpBytes)).toString(),
  };
}

async function observeTrafficThresholds(
  manager: EntityManager,
  accountId: string,
  row: TrafficMonthRow,
  baseLimit: string | null,
  used: bigint,
  occurredAt: Date,
) {
  if (baseLimit === null) return;
  const limit = BigInt(baseLimit) + BigInt(row.topUpBytes);
  const thresholds = newlyReachedTrafficThresholds(
    used,
    limit,
    row.notifiedThrough,
  );
  const notifiedThrough = thresholds.at(-1);
  if (notifiedThrough === undefined) return;
  const { scope, ownerId, month } = row;
  await manager.getRepository(trafficNotices).insert(
    thresholds.map((threshold) => ({
      accountId,
      scope,
      ownerId,
      month,
      threshold,
      usedBytes: used.toString(),
      limitBytes: limit.toString(),
      occurredAt,
    })),
  );
  await manager
    .getRepository(trafficMonths)
    .update({ scope, ownerId, month }, { notifiedThrough });
}

type TrafficPolicyTarget =
  { scope: "global" } | { scope: TrafficScope; ownerId: string };
interface TrafficPolicyChange {
  model: TrafficModel | null;
  siteLimit: bigint | null;
  poolLimit: bigint | null;
}
type TrafficAudit = (
  manager: EntityManager,
  event: {
    actor: string;
    action: string;
    outcome: "succeeded";
    occurredAt: Date;
    totalTopUpBytes?: string;
  },
) => Promise<void>;

function validateTrafficBytes(bytes: bigint) {
  if (bytes < 0n || bytes > maxTrafficBytes)
    throw new RangeError("Traffic bytes are outside the supported range.");
}
export async function scheduleSiteTrafficLimit(
  manager: EntityManager,
  accountId: string | null,
  bytes: number | null,
  now = new Date(),
) {
  const month = nextUtcTrafficMonth(now);
  const scope = accountId ? "account" : "global";
  const ownerId = accountId ?? globalTrafficOwner;
  const policies = manager.getRepository(trafficPolicies);
  const current = await policies.findOne({
    where: { scope, ownerId, month: LessThanOrEqual(month) },
    order: { month: "DESC" },
  });
  const limit = bytes === null ? null : BigInt(bytes);
  if (limit !== null) validateTrafficBytes(limit);
  await policies.upsert(
    {
      scope,
      ownerId,
      month,
      model: current?.model ?? null,
      poolLimit: current?.poolLimit ?? null,
      siteLimit: limit?.toString() ?? null,
    },
    ["scope", "ownerId", "month"],
  );
  return month;
}

export function scheduleTrafficPolicy(
  manager: EntityManager,
  target: TrafficPolicyTarget,
  policy: TrafficPolicyChange,
  now: Date,
  actor: string,
  audit: TrafficAudit,
) {
  if (
    target.scope === "site" &&
    (policy.model !== null || policy.poolLimit !== null)
  )
    throw new Error("Site traffic policy may only set the site limit.");
  if (
    policy.model !== null &&
    policy.model !== "independent" &&
    policy.poolLimit === null
  )
    throw new Error("A pooled traffic policy requires a pool limit.");
  if (policy.siteLimit !== null) validateTrafficBytes(policy.siteLimit);
  if (policy.poolLimit !== null) validateTrafficBytes(policy.poolLimit);
  const ownerId =
    target.scope === "global" ? globalTrafficOwner : target.ownerId;
  const month = nextUtcTrafficMonth(now);
  return manager.transaction(async (transaction) => {
    await transaction.getRepository(trafficPolicies).upsert(
      {
        scope: target.scope,
        ownerId,
        month,
        model: policy.model,
        siteLimit: policy.siteLimit?.toString() ?? null,
        poolLimit: policy.poolLimit?.toString() ?? null,
      },
      ["scope", "ownerId", "month"],
    );
    await audit(transaction, {
      actor,
      action: `traffic.policy.${target.scope}:${ownerId}:${month}`,
      outcome: "succeeded",
      occurredAt: now,
    });
    return month;
  });
}

export function grantTrafficTopUp(
  manager: EntityManager,
  target: { scope: TrafficScope; ownerId: string },
  bytes: bigint,
  now: Date,
  actor: string,
  audit: TrafficAudit,
) {
  validateTrafficBytes(bytes);
  if (bytes === 0n) throw new RangeError("Traffic top-up must be positive.");
  const month = utcTrafficMonth(now);
  return manager.transaction(async (transaction) => {
    const row = await lockTrafficMonth(
      transaction,
      target.scope,
      target.ownerId,
      month,
    );
    const total = BigInt(row.topUpBytes) + bytes;
    validateTrafficBytes(total);
    await transaction
      .getRepository(trafficMonths)
      .update({ ...target, month }, { topUpBytes: total.toString() });
    await audit(transaction, {
      actor,
      action: `traffic.top-up.${target.scope}:${target.ownerId}:${month}:${bytes}`,
      outcome: "succeeded",
      occurredAt: now,
      totalTopUpBytes: total.toString(),
    });
    return total;
  });
}

// The resolver authorizes the surface before admission. Use the same transaction.
export function admitTraffic(
  manager: EntityManager,
  scope: CustomerUsageScope,
  now: Date,
): Promise<TrafficAdmission<string>>;
export function admitTraffic(
  manager: EntityManager,
  scope: CustomerUsageScope,
  now: Date,
  meterBody: boolean,
): Promise<TrafficAdmission<string | null>>;
export async function admitTraffic(
  manager: EntityManager,
  scope: CustomerUsageScope,
  now: Date,
  meterBody = true,
): Promise<TrafficAdmission<string | null>> {
  const month = utcTrafficMonth(now);
  const account = await lockTrafficMonth(
    manager,
    "account",
    scope.accountId,
    month,
  );
  const site = await lockTrafficMonth(manager, "site", scope.siteId, month);
  const policy = await readTrafficPolicy(manager, scope, month);
  const noticeLimits = trafficNoticeLimits(policy);
  await observeTrafficThresholds(
    manager,
    scope.accountId,
    account,
    noticeLimits.noticePoolLimit,
    BigInt(account.confirmedBytes),
    now,
  );
  await observeTrafficThresholds(
    manager,
    scope.accountId,
    site,
    noticeLimits.noticeSiteLimit,
    BigInt(site.confirmedBytes),
    now,
  );
  const usageHour = await recordCustomerRequest(manager, scope, now);
  if (
    trafficIsExhausted(policy, {
      siteBytes: BigInt(site.confirmedBytes),
      accountBytes: BigInt(account.confirmedBytes),
      siteTopUp: BigInt(site.topUpBytes),
      accountTopUp: BigInt(account.topUpBytes),
    })
  )
    return { status: "exhausted" } as const;
  if (!meterBody) return { status: "admitted", transferId: null } as const;
  const transferId = randomUUID();
  await manager
    .getRepository(trafficTransfers)
    .insert({ id: transferId, ...scope, month, usageHour, ...noticeLimits });
  return { status: "admitted", transferId } as const;
}

export async function closeTraffic(
  manager: EntityManager,
  transferId: string,
  pageView = false,
) {
  if (!pageView) {
    await manager.getRepository(trafficTransfers).delete(transferId);
    return;
  }
  await manager.transaction(async (transaction) => {
    const transfers = transaction.getRepository(trafficTransfers);
    const transfer = await transfers.findOne({
      where: { id: transferId },
      lock: { mode: "pessimistic_write" },
    });
    if (!transfer) return;
    await incrementCustomerUsage(transaction, transfer, "pageViews", "1");
    await transfers.delete(transferId);
  });
}

export async function pruneIdleTrafficTransfers(
  manager: EntityManager,
  now: Date,
) {
  const idleBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  await manager
    .getRepository(trafficTransfers)
    .delete({ updatedAt: LessThan(idleBefore) });
}

export function confirmTraffic(
  manager: EntityManager,
  transferId: string,
  cumulativeBytes: bigint,
) {
  if (cumulativeBytes < 0n || cumulativeBytes > maxTrafficBytes)
    throw new RangeError("Invalid cumulative traffic bytes.");
  return manager.transaction(async (transaction) => {
    const transfers = transaction.getRepository(trafficTransfers);
    const transfer = await transfers.findOne({
      where: { id: transferId },
      lock: { mode: "pessimistic_write" },
    });
    if (!transfer) return false;
    const increase = cumulativeBytes - BigInt(transfer.confirmedBytes);
    if (increase <= 0n) return true;
    const account = await lockTrafficMonth(
      transaction,
      "account",
      transfer.accountId,
      transfer.month,
    );
    const site = await lockTrafficMonth(
      transaction,
      "site",
      transfer.siteId,
      transfer.month,
    );
    const months = transaction.getRepository(trafficMonths);
    const legacyLimits =
      transfer.noticeSiteLimit === null && transfer.noticePoolLimit === null
        ? trafficNoticeLimits(
            await readTrafficPolicy(transaction, transfer, transfer.month),
          )
        : undefined;
    const noticeLimits = legacyLimits ?? transfer;
    const now = new Date();
    for (const [row, baseLimit] of [
      [account, noticeLimits.noticePoolLimit],
      [site, noticeLimits.noticeSiteLimit],
    ] as const) {
      const used = BigInt(row.confirmedBytes) + increase;
      await months.update(
        { scope: row.scope, ownerId: row.ownerId, month: row.month },
        { confirmedBytes: used.toString() },
      );
      await observeTrafficThresholds(
        transaction,
        transfer.accountId,
        row,
        baseLimit,
        used,
        now,
      );
    }
    await transfers.update(
      { id: transferId },
      { confirmedBytes: cumulativeBytes.toString(), ...legacyLimits },
    );
    await incrementCustomerUsage(
      transaction,
      transfer,
      "confirmedBytes",
      increase.toString(),
    );
    return true;
  });
}
