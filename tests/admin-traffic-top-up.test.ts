import { beforeEach, expect, it, vi } from "vitest";
import { grantAdminTrafficTopUp } from "../apps/api/src/admin-traffic-top-up";
import { adminTrafficTopUpSchema } from "../contracts/src/admin";

const mocks = vi.hoisted(() => ({
  lockActiveAdmin: vi.fn(),
  existsVerifiedOwner: vi.fn(),
  readSiteAccountId: vi.fn(),
  findAdminAudit: vi.fn(),
  recordAdminAudit: vi.fn(),
  grantTrafficTopUp: vi.fn(),
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  lockActiveAdmin: mocks.lockActiveAdmin,
  existsVerifiedOwner: mocks.existsVerifiedOwner,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  readSiteAccountId: mocks.readSiteAccountId,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  findAdminAudit: mocks.findAdminAudit,
  recordAdminAudit: mocks.recordAdminAudit,
}));
vi.mock("../modules/usage/dist/composition.js", () => ({
  grantTrafficTopUp: mocks.grantTrafficTopUp,
}));

const manager = {};
const transaction = vi.fn((work: (value: unknown) => unknown) => work(manager));
const database = { transaction } as unknown as Parameters<
  typeof grantAdminTrafficTopUp
>[0];
const actor = { adminId: "admin-1", version: 0 } as Parameters<
  typeof grantAdminTrafficTopUp
>[1];
const accountId = "11111111-1111-4111-8111-111111111111";
const siteId = "22222222-2222-4222-8222-222222222222";
const requestId = "33333333-3333-4333-8333-333333333333";
const now = new Date("2026-12-29T10:00:00.000Z");
const command = (over: object = {}) =>
  adminTrafficTopUpSchema.parse({
    requestId,
    target: { scope: "site", accountId, siteId },
    bytes: 500,
    reason: "Goodwill",
    ...over,
  });

beforeEach(() => {
  vi.resetAllMocks();
  transaction.mockImplementation((work) => work(manager));
  mocks.lockActiveAdmin.mockResolvedValue({ id: "admin-1" });
  mocks.existsVerifiedOwner.mockResolvedValue(true);
  mocks.readSiteAccountId.mockResolvedValue(accountId);
  mocks.findAdminAudit.mockResolvedValue(null);
  mocks.grantTrafficTopUp.mockImplementation(
    async (_m, _t, bytes: bigint, _now, _actor, audit) => {
      await audit(manager, {
        actor: "admin-1",
        action: `traffic.top-up.site:${siteId}:2026-12:${bytes}`,
        outcome: "succeeded",
        occurredAt: now,
        totalTopUpBytes: "1500",
      });
      return 1500n;
    },
  );
});

it("refuses a caller without an active administrator before touching traffic", async () => {
  mocks.lockActiveAdmin.mockResolvedValue(undefined);
  expect(await grantAdminTrafficTopUp(database, actor, command(), now)).toBe(
    "unauthorized",
  );
  expect(mocks.grantTrafficTopUp).not.toHaveBeenCalled();
  expect(mocks.recordAdminAudit).not.toHaveBeenCalled();
});

it("rejects an unknown owner and a site that belongs to another account", async () => {
  mocks.existsVerifiedOwner.mockResolvedValue(false);
  expect(await grantAdminTrafficTopUp(database, actor, command(), now)).toBe(
    "not-found",
  );
  mocks.existsVerifiedOwner.mockResolvedValue(true);
  mocks.readSiteAccountId.mockResolvedValue(
    "44444444-4444-4444-8444-444444444444",
  );
  expect(await grantAdminTrafficTopUp(database, actor, command(), now)).toBe(
    "not-found",
  );
  expect(mocks.grantTrafficTopUp).not.toHaveBeenCalled();
});

it("applies the top-up once, audits it under the request id and reports the new total", async () => {
  const result = await grantAdminTrafficTopUp(database, actor, command(), now);
  expect(result).toEqual({
    status: "applied",
    month: "2026-12",
    totalTopUpBytes: "1500",
  });
  expect(mocks.grantTrafficTopUp).toHaveBeenCalledWith(
    manager,
    { scope: "site", ownerId: siteId },
    500n,
    now,
    "admin-1",
    expect.any(Function),
  );
  expect(mocks.recordAdminAudit).toHaveBeenCalledWith(
    manager,
    expect.objectContaining({
      action: `traffic.top-up.site:${siteId}:2026-12:500`,
      details: {
        accountId,
        siteId,
        scope: "site",
        reason: "Goodwill",
        next: "1500",
      },
    }),
    requestId,
  );
});

it("uses the account row for an account top-up", async () => {
  await grantAdminTrafficTopUp(
    database,
    actor,
    command({ target: { scope: "account", accountId } }),
    now,
  );
  expect(mocks.grantTrafficTopUp.mock.calls[0]?.[1]).toEqual({
    scope: "account",
    ownerId: accountId,
  });
  expect(mocks.readSiteAccountId).not.toHaveBeenCalled();
});

it("replays a repeated request without granting again and rejects a changed one", async () => {
  mocks.findAdminAudit.mockResolvedValue({
    action: `traffic.top-up.site:${siteId}:2026-12:500`,
    details: { next: "1500" },
  });
  expect(await grantAdminTrafficTopUp(database, actor, command(), now)).toEqual(
    {
      status: "replayed",
      month: "2026-12",
      totalTopUpBytes: "1500",
    },
  );
  expect(mocks.grantTrafficTopUp).not.toHaveBeenCalled();
  expect(
    await grantAdminTrafficTopUp(database, actor, command({ bytes: 600 }), now),
  ).toBe("conflict");
  expect(
    await grantAdminTrafficTopUp(
      database,
      actor,
      command(),
      new Date("2027-01-02T00:00:00.000Z"),
    ),
  ).toEqual({
    status: "replayed",
    month: "2026-12",
    totalTopUpBytes: "1500",
  });
  expect(
    await grantAdminTrafficTopUp(
      database,
      actor,
      command({ target: { scope: "account", accountId } }),
      now,
    ),
  ).toBe("conflict");
  expect(mocks.grantTrafficTopUp).not.toHaveBeenCalled();
});

it("treats a concurrent duplicate as a replay of the winner", async () => {
  transaction
    .mockImplementationOnce(async () => {
      throw Object.assign(new Error("duplicate"), { code: "23505" });
    })
    .mockImplementation((work) => work(manager));
  mocks.findAdminAudit.mockResolvedValue({
    action: `traffic.top-up.site:${siteId}:2026-12:500`,
    details: { next: "1500" },
  });
  expect(
    await grantAdminTrafficTopUp(database, actor, command(), now),
  ).toMatchObject({
    status: "replayed",
  });
  transaction.mockReset();
  transaction.mockImplementation(async () => {
    throw Object.assign(new Error("duplicate"), { code: "23505" });
  });
  expect(await grantAdminTrafficTopUp(database, actor, command(), now)).toBe(
    "conflict",
  );
  transaction.mockImplementation(async () => {
    throw new Error("disk full");
  });
  await expect(
    grantAdminTrafficTopUp(database, actor, command(), now),
  ).rejects.toThrow("disk full");
});

it("rejects non-positive and oversized amounts at the contract", () => {
  for (const bytes of [0, -1, 1.5, 1_099_511_627_777])
    expect(
      adminTrafficTopUpSchema.safeParse({
        requestId,
        target: { scope: "account", accountId },
        bytes,
        reason: "r",
      }).success,
    ).toBe(false);
});
