import { expect, it, vi } from "vitest";
import { TrafficAccounting1765756806660 } from "../modules/usage/src/infrastructure/migrations/1765756806660-traffic-accounting";
import { CustomerUsage1765756806670 } from "../modules/usage/src/infrastructure/migrations/1765756806670-customer-usage";
import {
  admitTraffic,
  closeTraffic,
  confirmTraffic,
  grantTrafficTopUp,
  pruneIdleTrafficTransfers,
  scheduleTrafficPolicy,
} from "../modules/usage/src/infrastructure/traffic-accounting";

type EntityManager = Parameters<typeof admitTraffic>[0];

it("adds the hourly attribution without assigning old transfers to an invented hour", async () => {
  const migration = new CustomerUsage1765756806670();
  const createTable = vi.fn();
  const addColumn = vi.fn();
  const dropTable = vi.fn();
  const dropColumn = vi.fn();
  const exists = vi.fn().mockResolvedValue(false);
  const runner = {
    createTable,
    addColumn,
    dropTable,
    dropColumn,
    manager: { getRepository: () => ({ exists }) },
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(createTable).toHaveBeenCalledWith(
    expect.objectContaining({
      name: "usage_customer_hour",
    }),
  );
  expect(addColumn).toHaveBeenCalledWith(
    "usage_traffic_transfer",
    expect.objectContaining({ name: "usage_hour", isNullable: true }),
  );
  exists.mockResolvedValueOnce(true);
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(dropColumn).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropColumn).toHaveBeenCalledWith(
    "usage_traffic_transfer",
    "usage_hour",
  );
  expect(dropTable).toHaveBeenCalledWith("usage_customer_hour");
});

it("creates indexed confirmation receipts and guards migration reversal against data loss", async () => {
  const migration = new TrafficAccounting1765756806660();
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const exists = vi.fn().mockResolvedValue(false);
  const runner = {
    createTable,
    dropTable,
    manager: { getRepository: () => ({ exists }) },
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(createTable.mock.calls.map(([table]) => table.name)).toEqual([
    "usage_traffic_month",
    "usage_traffic_policy",
    "usage_traffic_transfer",
  ]);
  expect(createTable.mock.calls[2]?.[0].indices[0].columnNames).toEqual([
    "updated_at",
  ]);
  exists.mockResolvedValueOnce(true);
  await expect(migration.down(runner)).rejects.toThrow(
    "Refusing to discard stored traffic records.",
  );
  expect(dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropTable.mock.calls).toEqual([
    ["usage_traffic_transfer"],
    ["usage_traffic_policy"],
    ["usage_traffic_month"],
  ]);
});

const scope = {
  accountId: "account",
  siteId: "site",
  surface: "live" as const,
};
const now = new Date("2026-12-31T23:59:59Z");

function ledger() {
  const insertMonth = {
    insert: () => insertMonth,
    values: vi.fn(() => insertMonth),
    orIgnore: () => insertMonth,
    execute: vi.fn().mockResolvedValue(undefined),
  };
  const months = {
    createQueryBuilder: () => insertMonth,
    findOneOrFail: vi.fn(
      async ({
        where,
      }: {
        where: { scope: string; ownerId: string; month: string };
      }) => ({
        ...where,
        confirmedBytes: "0",
        topUpBytes: "0",
        notifiedThrough: 0,
      }),
    ),
    update: vi.fn().mockResolvedValue(undefined),
  };
  const policies = {
    findOne: vi.fn().mockResolvedValue(null),
    upsert: vi.fn(),
  };
  const transfers = {
    findOne: vi.fn().mockResolvedValue(null),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const hours = {
    createQueryBuilder: () => insertMonth,
    increment: vi.fn(),
    update: vi.fn(),
  };
  const notices = { insert: vi.fn() };
  const repos = new Map<string, object>([
    ["TrafficMonth", months],
    ["TrafficPolicy", policies],
    ["TrafficTransfer", transfers],
    ["CustomerUsageHour", hours],
    ["TrafficNotice", notices],
  ]);
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) => {
      const repository = repos.get(options.name);
      if (!repository) throw new Error(`Unexpected repository ${options.name}`);
      return repository;
    },
    transaction: async <T>(action: (manager: EntityManager) => Promise<T>) =>
      action(entityManager),
  };
  const entityManager = manager as unknown as EntityManager;
  return { entityManager, months, policies, transfers, hours, notices };
}

it("applies effective model and site limits before creating a receipt for a response body", async () => {
  const { entityManager, months, policies, transfers, hours, notices } =
    ledger();
  policies.findOne
    .mockResolvedValueOnce({
      model: "hybrid",
      poolLimit: "100",
      siteLimit: "10",
    })
    .mockResolvedValueOnce({ model: null, poolLimit: null, siteLimit: "5" })
    .mockResolvedValueOnce({ siteLimit: "1" });
  months.findOneOrFail
    .mockResolvedValueOnce({
      confirmedBytes: "99",
      topUpBytes: "0",
      scope: "account",
      ownerId: scope.accountId,
      month: "2026-12",
      notifiedThrough: 0,
    })
    .mockResolvedValueOnce({
      confirmedBytes: "1",
      topUpBytes: "0",
      scope: "site",
      ownerId: scope.siteId,
      month: "2026-12",
      notifiedThrough: 0,
    });
  expect(await admitTraffic(entityManager, scope, now)).toEqual({
    status: "exhausted",
  });
  expect(await admitTraffic(entityManager, scope, now, false)).toEqual({
    status: "admitted",
    transferId: null,
  });
  expect(transfers.insert).not.toHaveBeenCalled();
  const admission = await admitTraffic(entityManager, scope, now);
  expect(admission.status).toBe("admitted");
  if (admission.status !== "admitted")
    throw new Error("Test admission required.");
  expect(transfers.insert).toHaveBeenCalledWith({
    id: admission.transferId,
    ...scope,
    month: "2026-12",
    usageHour: new Date("2026-12-31T23:00:00Z"),
    noticeSiteLimit: "10000000000",
    noticePoolLimit: null,
  });
  expect(
    notices.insert.mock.calls.map(([batch]) =>
      batch.map(({ threshold }: { threshold: number }) => threshold),
    ),
  ).toEqual([
    [80, 90],
    [80, 90, 100],
  ]);
  expect(hours.increment).toHaveBeenCalledTimes(3);
  expect(hours.increment).toHaveBeenLastCalledWith(
    { ...scope, hour: new Date("2026-12-31T23:00:00Z") },
    "requests",
    1,
  );
});

it("updates both period totals with only the cumulative delta and retires receipts", async () => {
  const { entityManager, months, transfers, hours } = ledger();
  const receipt = {
    id: "receipt",
    ...scope,
    month: "2026-11",
    confirmedBytes: "2",
    usageHour: new Date("2026-11-30T23:00:00Z"),
    noticeSiteLimit: "10000000000",
    noticePoolLimit: null,
  };
  transfers.findOne
    .mockResolvedValueOnce(receipt)
    .mockResolvedValueOnce(receipt);
  expect(await confirmTraffic(entityManager, receipt.id, 9n)).toBe(true);
  expect(months.update.mock.calls).toEqual([
    [
      { scope: "account", ownerId: scope.accountId, month: receipt.month },
      { confirmedBytes: "7" },
    ],
    [
      { scope: "site", ownerId: scope.siteId, month: receipt.month },
      { confirmedBytes: "7" },
    ],
  ]);
  expect(transfers.update).toHaveBeenCalledWith(
    { id: receipt.id },
    { confirmedBytes: "9" },
  );
  expect(await confirmTraffic(entityManager, receipt.id, 2n)).toBe(true);
  expect(transfers.update).toHaveBeenCalledTimes(1);
  expect(await confirmTraffic(entityManager, "gone", 9n)).toBe(false);
  expect(hours.increment.mock.calls).toEqual([
    [{ ...scope, hour: receipt.usageHour }, "confirmedBytes", "7"],
  ]);
  expect(() => confirmTraffic(entityManager, receipt.id, -1n)).toThrow(
    RangeError,
  );
  await closeTraffic(entityManager, receipt.id);
  await pruneIdleTrafficTransfers(entityManager, now);
  expect(transfers.delete).toHaveBeenNthCalledWith(1, receipt.id);
  expect(transfers.delete).toHaveBeenNthCalledWith(2, {
    updatedAt: expect.objectContaining({
      value: new Date("2026-12-30T23:59:59Z"),
    }),
  });
});

it("records a completed page once and preserves legacy receipt behavior", async () => {
  const { entityManager, transfers, hours } = ledger();
  const usageHour = new Date("2026-12-31T23:00:00Z");
  transfers.findOne
    .mockResolvedValueOnce({ ...scope, usageHour })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...scope, usageHour: null });
  await closeTraffic(entityManager, "page", true);
  await closeTraffic(entityManager, "page", true);
  await closeTraffic(entityManager, "legacy", true);
  expect(hours.increment.mock.calls).toEqual([
    [{ ...scope, hour: usageHour }, "pageViews", "1"],
  ]);
  expect(transfers.delete.mock.calls).toEqual([["page"], ["legacy"]]);
});

it("audits policy changes for next UTC month and top-ups for the current month", async () => {
  const { entityManager, policies, months } = ledger();
  const audit = vi.fn().mockResolvedValue(undefined);
  const target = { scope: "site" as const, ownerId: scope.siteId };
  const change = { model: null, siteLimit: 25n, poolLimit: null };
  expect(
    await scheduleTrafficPolicy(
      entityManager,
      target,
      change,
      now,
      "admin",
      audit,
    ),
  ).toBe("2027-01");
  expect(policies.upsert).toHaveBeenCalledWith(
    {
      ...target,
      month: "2027-01",
      siteLimit: "25",
      model: null,
      poolLimit: null,
    },
    ["scope", "ownerId", "month"],
  );
  expect(
    await grantTrafficTopUp(entityManager, target, 5n, now, "admin", audit),
  ).toBe(5n);
  expect(months.update).toHaveBeenCalledWith(
    { ...target, month: "2026-12" },
    { topUpBytes: "5" },
  );
  expect(audit.mock.calls).toEqual([
    [
      entityManager,
      {
        action: "traffic.policy.site:site:2027-01",
        actor: "admin",
        occurredAt: now,
        outcome: "succeeded",
      },
    ],
    [
      entityManager,
      {
        action: "traffic.top-up.site:site:2026-12:5",
        actor: "admin",
        occurredAt: now,
        outcome: "succeeded",
        totalTopUpBytes: "5",
      },
    ],
  ]);
  expect(() =>
    grantTrafficTopUp(entityManager, target, 0n, now, "admin", audit),
  ).toThrow("positive");
  expect(() =>
    scheduleTrafficPolicy(
      entityManager,
      target,
      { ...change, model: "pool" },
      now,
      "admin",
      audit,
    ),
  ).toThrow("Site traffic policy");
  expect(() =>
    scheduleTrafficPolicy(
      entityManager,
      { scope: "global" },
      { ...change, model: "pool" },
      now,
      "admin",
      audit,
    ),
  ).toThrow("requires a pool limit");
});
