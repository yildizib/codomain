import { expect, it, vi } from "vitest";
import { usageRetentionStarts } from "../modules/usage/src/domain/usage-report";
import { UsageReport1765756806680 } from "../modules/usage/src/infrastructure/migrations/1765756806680-usage-report";
import {
  readAuthorizedCustomerUsage,
  readCustomerUsageReport,
  refreshCustomerUsage,
} from "../modules/usage/src/infrastructure/customer-usage-report";

type Manager = Parameters<typeof refreshCustomerUsage>[0];
const now = new Date("2027-03-01T12:07:00Z");
const activeHour = new Date("2027-01-30T11:00:00Z");
const archivedHour = new Date("2027-01-29T11:00:00Z");
const scope = { accountId: "account", siteId: "site", surface: "live" };

function reports() {
  const insert = {
    insert: () => insert,
    values: vi.fn(() => insert),
    orIgnore: () => insert,
    execute: vi.fn(),
  };
  const state = {
    createQueryBuilder: () => insert,
    findOneOrFail: vi.fn().mockResolvedValue({ refreshedAt: null }),
    findOneBy: vi.fn().mockResolvedValue({ refreshedAt: now }),
    update: vi.fn(),
  };
  const hours = {
    findBy: vi.fn().mockResolvedValue([]),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const buckets = {
    find: vi.fn().mockResolvedValue([]),
    findOneBy: vi.fn().mockResolvedValue(null),
    upsert: vi.fn(),
    delete: vi.fn(),
  };
  const transfers = { findBy: vi.fn().mockResolvedValue([]) };
  const repositories = new Map<string, object>([
    ["UsageRefreshState", state],
    ["CustomerUsageHour", hours],
    ["UsageReportBucket", buckets],
    ["TrafficTransfer", transfers],
    ["TrafficNotice", { find: vi.fn().mockResolvedValue([]) }],
  ]);
  const transaction = vi
    .fn()
    .mockImplementation(
      (
        isolation: ((manager: Manager) => Promise<unknown>) | string,
        read?: (manager: Manager) => Promise<unknown>,
      ) =>
        typeof isolation === "function" ? isolation(manager) : read?.(manager),
    );
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      repositories.get(options.name),
    transaction,
  } as unknown as Manager;
  return { manager, state, hours, buckets, transfers, transaction };
}

it("uses UTC bucket retention boundaries and clamps February 29 for daily retention", () => {
  expect(usageRetentionStarts(new Date("2028-02-29T01:15:00+02:00"))).toEqual({
    hour: new Date("2028-01-29T23:00:00Z"),
    day: new Date("2027-02-28T00:00:00Z"),
    month: new Date("2027-03-01T00:00:00Z"),
  });
  expect(usageRetentionStarts(new Date("2028-02-29T12:15:00Z")).day).toEqual(
    new Date("2027-02-28T00:00:00Z"),
  );
});

it("does not query unowned reports and returns precision-safe totals without internal IDs", async () => {
  const { manager, buckets } = reports();
  const query = {
    siteId: "site",
    period: "hour" as const,
    surface: "preview" as const,
    from: "2027-03-01T00:00:00Z",
    until: "2027-03-02T00:00:00Z",
  };
  const authorize = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  expect(
    await readAuthorizedCustomerUsage(manager, "account", query, authorize),
  ).toBeUndefined();
  expect(buckets.find).not.toHaveBeenCalled();
  const start = new Date(query.from);
  const totals = {
    requests: "2",
    pageViews: "1",
    confirmedBytes: "9007199254740993",
  };
  buckets.find.mockResolvedValueOnce([
    { ...totals, start, surface: "preview", accountId: "account" },
  ]);
  expect(
    await readAuthorizedCustomerUsage(manager, "account", query, authorize),
  ).toEqual({
    refreshedAt: now.toISOString(),
    totals,
    trafficNotices: [],
    buckets: [{ ...totals, start: start.toISOString(), surface: "preview" }],
  });
  expect(authorize).toHaveBeenCalledWith(manager);
});

it("adds only the unpublished delta, acknowledges the snapshot conditionally, and pins active hours", async () => {
  const { manager, state, hours, buckets, transfers } = reports();
  const observed = { requests: "2", pageViews: "1", confirmedBytes: "9" };
  const pending = {
    ...scope,
    ...observed,
    hour: activeHour,
    published: { requests: "1", pageViews: "0", confirmedBytes: "5" },
  };
  hours.findBy
    .mockResolvedValueOnce([pending])
    .mockResolvedValueOnce([pending, { ...pending, hour: archivedHour }]);
  transfers.findBy.mockResolvedValueOnce([{ ...scope, usageHour: activeHour }]);
  buckets.findOneBy.mockResolvedValue({
    requests: "20",
    pageViews: "10",
    confirmedBytes: "50",
  });
  expect(await refreshCustomerUsage(manager, now)).toBe(true);
  expect(
    buckets.upsert.mock.calls.map(([row]) => [
      row.scope,
      row.period,
      row.requests,
      row.pageViews,
      row.confirmedBytes,
    ]),
  ).toEqual([
    ["account", "day", "21", "11", "54"],
    ["site", "day", "21", "11", "54"],
    ["account", "month", "21", "11", "54"],
    ["site", "month", "21", "11", "54"],
  ]);
  expect(hours.update.mock.calls).toEqual([
    [{ ...scope, hour: activeHour }, { published: observed }],
    [{ ...scope, hour: activeHour, ...observed }, { reportPending: false }],
  ]);
  expect(hours.delete.mock.calls).toEqual([
    [{ ...scope, hour: archivedHour, reportPending: false }],
  ]);
  expect(state.update).toHaveBeenCalledWith(
    { id: "customer" },
    { refreshedAt: now },
  );
});

it("does not touch reports twice in one quarter and reads only the requested owner and surface", async () => {
  const { manager, state, hours, buckets, transaction } = reports();
  state.findOneOrFail.mockResolvedValueOnce({ refreshedAt: now });
  expect(
    await refreshCustomerUsage(manager, new Date("2027-03-01T12:14:59Z")),
  ).toBe(false);
  expect(hours.findBy).not.toHaveBeenCalled();
  const range = { from: new Date("2027-03-01T00:00:00Z"), until: now };
  expect(
    await readCustomerUsageReport(manager, {
      accountId: "account",
      siteId: "site",
      period: "hour",
      surface: "preview",
      ...range,
    }),
  ).toEqual({ refreshedAt: now, buckets: [] });
  expect(transaction).toHaveBeenLastCalledWith(
    "REPEATABLE READ",
    expect.any(Function),
  );
  expect(buckets.find).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        accountId: "account",
        ownerId: "site",
        scope: "site",
        surface: "preview",
      }),
    }),
  );
  state.findOneBy.mockResolvedValueOnce(null);
  expect(
    (
      await readCustomerUsageReport(manager, {
        accountId: "account",
        period: "month",
        ...range,
      })
    ).refreshedAt,
  ).toBeNull();
});

it("can reverse an empty migration but preserves published report history", async () => {
  const migration = new UsageReport1765756806680();
  const exists = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const dropTable = vi.fn();
  const addColumns = vi.fn();
  const runner = {
    manager: { getRepository: () => ({ exists }) },
    addColumns,
    createTable: vi.fn(),
    createIndex: vi.fn(),
    dropTable,
    dropIndex: vi.fn(),
    dropColumns: vi.fn(),
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(addColumns).toHaveBeenCalledWith(
    "usage_customer_hour",
    expect.arrayContaining([
      expect.objectContaining({ name: "report_pending", default: true }),
    ]),
  );
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropTable.mock.calls).toEqual([
    ["usage_refresh_state"],
    ["usage_report_bucket"],
  ]);
});
