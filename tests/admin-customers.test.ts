import { beforeEach, expect, it, vi } from "vitest";
import {
  decodeAdminCursor,
  encodeAdminCursor,
} from "../apps/api/src/admin-cursor";
import {
  listAdminCustomerPage,
  readAdminCustomerDetail,
} from "../apps/api/src/admin-customers";
import {
  adminCustomerSchema,
  adminCustomersSchema,
} from "../contracts/src/admin";

const mocks = vi.hoisted(() => ({
  lockActiveAdmin: vi.fn(),
  listAdminCustomers: vi.fn(),
  readAdminCustomer: vi.fn(),
  countAdminSites: vi.fn(),
  listAdminSites: vi.fn(),
  readLiveVersionNumbers: vi.fn(),
  resolveVersionLimit: vi.fn(),
  resolveSiteSlotLimit: vi.fn(),
  resolveStorageLimits: vi.fn(),
  resolveSiteAddressChangeLimit: vi.fn(),
  readAdminTraffic: vi.fn(),
  resolveUploadPolicy: vi.fn(),
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  lockActiveAdmin: mocks.lockActiveAdmin,
  listAdminCustomers: mocks.listAdminCustomers,
  readAdminCustomer: mocks.readAdminCustomer,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  countAdminSites: mocks.countAdminSites,
  listAdminSites: mocks.listAdminSites,
}));
vi.mock("../modules/publishing/dist/composition.js", () => ({
  readLiveVersionNumbers: mocks.readLiveVersionNumbers,
  resolveVersionLimit: mocks.resolveVersionLimit,
}));
vi.mock("../modules/usage/dist/composition.js", () => ({
  resolveSiteSlotLimit: mocks.resolveSiteSlotLimit,
  resolveStorageLimits: mocks.resolveStorageLimits,
  resolveSiteAddressChangeLimit: mocks.resolveSiteAddressChangeLimit,
  readAdminTraffic: mocks.readAdminTraffic,
}));
vi.mock("../modules/content/dist/composition.js", () => ({
  resolveUploadPolicy: mocks.resolveUploadPolicy,
}));

const manager = {};
const database = {
  transaction: (work: (value: unknown) => unknown) => work(manager),
} as unknown as Parameters<typeof listAdminCustomerPage>[0];
const actor = { adminId: "admin", version: 0 } as Parameters<
  typeof listAdminCustomerPage
>[1];
const accountId = "11111111-1111-4111-8111-111111111111";
const siteId = "22222222-2222-4222-8222-222222222222";
const created = new Date("2026-12-01T00:00:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.lockActiveAdmin.mockResolvedValue({ id: "admin" });
});

it("round-trips cursors and rejects anything that is not a time and an id", () => {
  const cursor = encodeAdminCursor({ at: created, id: accountId });
  expect(decodeAdminCursor(cursor)).toEqual({ at: created, id: accountId });
  expect(decodeAdminCursor(undefined)).toBeUndefined();
  for (const bad of [
    "!!",
    Buffer.from("{}").toString("base64url"),
    Buffer.from('["x","y"]').toString("base64url"),
    Buffer.from(`["2026-12-01T00:00:00.000Z","'; drop"]`).toString("base64url"),
    Buffer.from("[1,2]").toString("base64url"),
  ])
    expect(decodeAdminCursor(bad)).toBe("invalid");
});

it("lists customers for an administrator only and rejects a bad cursor", async () => {
  mocks.lockActiveAdmin.mockResolvedValue(undefined);
  expect(await listAdminCustomerPage(database, actor, {})).toBe("unauthorized");
  expect(mocks.listAdminCustomers).not.toHaveBeenCalled();
  mocks.lockActiveAdmin.mockResolvedValue({ id: "admin" });
  expect(await listAdminCustomerPage(database, actor, { cursor: "zz" })).toBe(
    "invalid",
  );
});

it("pages customers with site counts and an opaque next cursor", async () => {
  mocks.listAdminCustomers.mockResolvedValue({
    customers: [
      {
        id: accountId,
        email: "a@example.test",
        createdAt: created,
        state: "suspended",
      },
    ],
    next: { createdAt: created, id: accountId },
  });
  mocks.countAdminSites.mockResolvedValue(new Map([[accountId, 2]]));
  const page = await listAdminCustomerPage(database, actor, {
    search: "50%_",
    state: "suspended",
    limit: 10,
  });
  expect(mocks.listAdminCustomers).toHaveBeenCalledWith(
    manager,
    { search: "50%_", state: "suspended", limit: 10 },
    expect.any(Date),
  );
  expect(page).not.toBe("unauthorized");
  const parsed = adminCustomersSchema.parse(page);
  expect(parsed.customers[0]).toEqual({
    id: accountId,
    email: "a@example.test",
    createdAt: "2026-12-01T00:00:00.000Z",
    state: "suspended",
    siteCount: 2,
  });
  expect(decodeAdminCursor(parsed.nextCursor ?? undefined)).toEqual({
    at: created,
    id: accountId,
  });
  mocks.listAdminCustomers.mockResolvedValue({ customers: [], next: null });
  mocks.countAdminSites.mockResolvedValue(new Map());
  expect(await listAdminCustomerPage(database, actor, {})).toEqual({
    customers: [],
    nextCursor: null,
  });
  expect(mocks.listAdminCustomers.mock.calls[1]?.[1].limit).toBe(25);
});

it("shows suspended and pending-deletion accounts like any other state", async () => {
  for (const state of ["suspended", "pending-deletion"] as const) {
    mocks.readAdminCustomer.mockResolvedValue({
      id: accountId,
      email: "a@example.test",
      createdAt: created,
      state,
    });
    mocks.countAdminSites.mockResolvedValue(new Map());
    mocks.listAdminSites.mockResolvedValue([]);
    mocks.readLiveVersionNumbers.mockResolvedValue(new Map());
    mocks.readAdminTraffic.mockResolvedValue({
      month: "2026-12",
      account: { limitBytes: 1n, source: "default" },
      sites: new Map(),
    });
    mocks.resolveSiteSlotLimit.mockResolvedValue({
      value: 5,
      source: "default",
    });
    mocks.resolveStorageLimits.mockResolvedValue({
      accountBytes: 9,
      accountSource: "default",
      siteBytes: null,
    });
    mocks.resolveVersionLimit.mockResolvedValue({
      value: undefined,
      source: "default",
    });
    mocks.resolveSiteAddressChangeLimit.mockResolvedValue({
      value: 3,
      source: "default",
    });
    mocks.resolveUploadPolicy.mockResolvedValue({
      fileBytes: { value: 1, source: "default" },
      batchBytes: { value: 2, source: "default" },
      batchFiles: { value: 3, source: "default" },
    });
    const detail = await readAdminCustomerDetail(
      database,
      actor,
      accountId,
      "codomain.test",
    );
    expect(adminCustomerSchema.parse(detail).customer.state).toBe(state);
  }
});

it("returns the customer with sites and the source of every effective limit", async () => {
  mocks.readAdminCustomer.mockResolvedValue({
    id: accountId,
    email: "a@example.test",
    createdAt: created,
    state: "active",
  });
  mocks.countAdminSites.mockResolvedValue(new Map([[accountId, 1]]));
  mocks.listAdminSites.mockResolvedValue([
    {
      id: siteId,
      name: "Blog",
      state: "online",
      label: "blog",
      suspended: false,
    },
  ]);
  mocks.readLiveVersionNumbers.mockResolvedValue(new Map([[siteId, 4]]));
  mocks.readAdminTraffic.mockResolvedValue({
    month: "2026-12",
    account: { limitBytes: 700n, source: "account" },
    sites: new Map([
      [
        siteId,
        { usedBytes: 40n, topUpBytes: 10n, limitBytes: 510n, source: "site" },
      ],
    ]),
  });
  mocks.resolveSiteSlotLimit.mockResolvedValue({ value: 9, source: "account" });
  mocks.resolveStorageLimits.mockImplementation(
    async (_m: unknown, _a: string, site: string | null) => ({
      accountBytes: 1000,
      accountSource: "default",
      siteBytes: site ? 300 : null,
    }),
  );
  mocks.resolveVersionLimit.mockResolvedValue({
    value: undefined,
    source: "default",
  });
  mocks.resolveSiteAddressChangeLimit.mockResolvedValue({
    value: 1,
    source: "account",
  });
  mocks.resolveUploadPolicy.mockResolvedValue({
    fileBytes: { value: 11, source: "account" },
    batchBytes: { value: 22, source: "default" },
    batchFiles: { value: 33, source: "default" },
  });
  const detail = adminCustomerSchema.parse(
    await readAdminCustomerDetail(database, actor, accountId, "codomain.test"),
  );
  expect(detail.customer.siteCount).toBe(1);
  expect(detail.sites).toEqual([
    {
      id: siteId,
      name: "Blog",
      hostname: "blog.codomain.test",
      state: "online",
      suspended: false,
      liveVersion: 4,
      trafficMonth: "2026-12",
      trafficUsedBytes: "40",
      trafficLimitBytes: "510",
      trafficTopUpBytes: "10",
      trafficLimitSource: "site",
      storageCapBytes: 300,
    },
  ]);
  expect(
    Object.fromEntries(
      detail.limits.map((l) => [l.resource, [l.value, l.source]]),
    ),
  ).toEqual({
    "site-slots": [9, "account"],
    "account-storage-bytes": [1000, "default"],
    "monthly-site-traffic-bytes": [700, "account"],
    "versions-per-site": [null, "default"],
    "subdomain-changes": [1, "account"],
    "upload-file-bytes": [11, "account"],
    "upload-batch-bytes": [22, "default"],
    "upload-files-per-batch": [33, "default"],
  });
  expect(JSON.stringify(detail)).not.toMatch(/token|draft|preview|secret/i);
});

it("refuses unauthorized callers and reports a missing account", async () => {
  mocks.lockActiveAdmin.mockResolvedValue(undefined);
  expect(
    await readAdminCustomerDetail(database, actor, accountId, "x.test"),
  ).toBe("unauthorized");
  mocks.lockActiveAdmin.mockResolvedValue({ id: "admin" });
  mocks.readAdminCustomer.mockResolvedValue(undefined);
  expect(
    await readAdminCustomerDetail(database, actor, accountId, "x.test"),
  ).toBe("not-found");
});
