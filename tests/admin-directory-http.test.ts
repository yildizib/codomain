import { expect, it, vi } from "vitest";
import { createApiApplication } from "../apps/api/src/api.module";
import { createAccountRuntime } from "../apps/api/src/account-runtime";

vi.mock("../apps/api/src/account-runtime", () => ({
  createAccountRuntime: vi.fn(),
}));

const origin = "https://panel.example.test";
const session = "s".repeat(43);
const accountId = "11111111-1111-4111-8111-111111111111";
const siteId = "22222222-2222-4222-8222-222222222222";
const requestId = "33333333-3333-4333-8333-333333333333";
const actor = { adminId: crypto.randomUUID(), version: 0 };

async function start() {
  const runtime = {
    listAdminCustomers: vi.fn(),
    readAdminCustomer: vi.fn(),
    listAdminAudit: vi.fn(),
    grantAdminTrafficTopUp: vi.fn(),
  };
  vi.mocked(createAccountRuntime).mockResolvedValueOnce({
    panelOrigin: origin,
    customerAccessOpen: vi.fn().mockResolvedValue(false),
    adminAccess: {
      authenticatedSession: async (candidate: string) =>
        candidate === session ? actor : undefined,
    },
    ...runtime,
  } as unknown as Awaited<ReturnType<typeof createAccountRuntime>>);
  const app = await createApiApplication();
  await app.listen(0, "127.0.0.1");
  const url = `${await app.getUrl()}/api/v1`;
  const call = (
    path: string,
    options: { body?: object; cookie?: string; origin?: string } = {},
  ) =>
    fetch(`${url}/${path}`, {
      method: options.body ? "POST" : "GET",
      headers: {
        Origin: options.origin ?? origin,
        ...(options.cookie ? { Cookie: options.cookie } : {}),
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : null,
    });
  return { app, runtime, call };
}
const admin = `__Host-codomain-admin-session=${session}`;
const topUp = {
  requestId,
  target: { scope: "site", accountId, siteId },
  bytes: 1000,
  reason: "Goodwill",
};

it("refuses anonymous and customer sessions on every directory route", async () => {
  const { app, runtime, call } = await start();
  try {
    for (const [path, body] of [
      ["admin/customers"],
      [`admin/customers/${accountId}`],
      ["admin/audit"],
      ["admin/traffic-top-ups", topUp],
    ] as const) {
      for (const cookie of [
        undefined,
        `__Host-codomain-session=${session}`,
        `__Host-codomain-admin-session=${"x".repeat(43)}`,
      ]) {
        const response = await call(path, {
          ...(body && { body }),
          ...(cookie && { cookie }),
        });
        expect(response.status, `${path} ${cookie}`).toBe(401);
      }
    }
    expect(runtime.listAdminCustomers).not.toHaveBeenCalled();
    expect(runtime.readAdminCustomer).not.toHaveBeenCalled();
    expect(runtime.listAdminAudit).not.toHaveBeenCalled();
    expect(runtime.grantAdminTrafficTopUp).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

it("lists customers and the audit log with validated, bounded queries", async () => {
  const { app, runtime, call } = await start();
  try {
    const customers = { customers: [], nextCursor: null };
    runtime.listAdminCustomers
      .mockResolvedValueOnce("unauthorized")
      .mockResolvedValueOnce("invalid")
      .mockResolvedValue(customers);
    const route = "admin/customers?search=a%25_&state=suspended&limit=5";
    expect((await call(route, { cookie: admin })).status).toBe(401);
    expect((await call(route, { cookie: admin })).status).toBe(400);
    const ok = await call(route, { cookie: admin });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(await ok.json()).toEqual(customers);
    expect(runtime.listAdminCustomers).toHaveBeenLastCalledWith(actor, {
      search: "a%_",
      state: "suspended",
      limit: 5,
    });
    for (const bad of [
      "limit=0",
      "limit=101",
      "state=gone",
      "unknown=1",
      "cursor=a b",
      "search=",
    ])
      expect(
        (await call(`admin/customers?${bad}`, { cookie: admin })).status,
        bad,
      ).toBe(400);

    runtime.listAdminAudit
      .mockResolvedValueOnce("invalid")
      .mockResolvedValue({ entries: [], nextCursor: null });
    expect((await call("admin/audit", { cookie: admin })).status).toBe(400);
    expect(
      (await call("admin/audit?action=limit&limit=2", { cookie: admin }))
        .status,
    ).toBe(200);
    expect(runtime.listAdminAudit).toHaveBeenLastCalledWith(actor, {
      action: "limit",
      limit: 2,
    });
    for (const bad of ["action=A%25", "limit=500", "x=1"])
      expect(
        (await call(`admin/audit?${bad}`, { cookie: admin })).status,
        bad,
      ).toBe(400);
  } finally {
    await app.close();
  }
});

it("reads one customer and maps a missing account to 404", async () => {
  const { app, runtime, call } = await start();
  try {
    runtime.readAdminCustomer
      .mockResolvedValueOnce("not-found")
      .mockResolvedValueOnce("unauthorized")
      .mockResolvedValue({ customer: { id: accountId } });
    expect(
      (await call(`admin/customers/${accountId}`, { cookie: admin })).status,
    ).toBe(404);
    expect(
      (await call(`admin/customers/${accountId}`, { cookie: admin })).status,
    ).toBe(401);
    expect(
      (await call("admin/customers/not-a-uuid", { cookie: admin })).status,
    ).toBe(404);
    expect(runtime.readAdminCustomer).toHaveBeenCalledTimes(2);
    expect(
      (await call(`admin/customers/${accountId}`, { cookie: admin })).status,
    ).toBe(200);
    expect(runtime.readAdminCustomer).toHaveBeenLastCalledWith(
      actor,
      accountId,
    );
  } finally {
    await app.close();
  }
});

it("grants a top-up only from the panel origin and maps each outcome", async () => {
  const { app, runtime, call } = await start();
  try {
    expect(
      (
        await call("admin/traffic-top-ups", {
          body: topUp,
          cookie: admin,
          origin: "https://evil.example.test",
        })
      ).status,
    ).toBe(403);
    expect(runtime.grantAdminTrafficTopUp).not.toHaveBeenCalled();
    for (const bad of [
      { ...topUp, bytes: 0 },
      { ...topUp, bytes: -5 },
      { ...topUp, extra: 1 },
      { ...topUp, requestId: "x" },
      { ...topUp, reason: "" },
    ])
      expect(
        (await call("admin/traffic-top-ups", { body: bad, cookie: admin }))
          .status,
      ).toBe(400);
    runtime.grantAdminTrafficTopUp
      .mockResolvedValueOnce("unauthorized")
      .mockResolvedValueOnce("not-found")
      .mockResolvedValueOnce("conflict")
      .mockResolvedValue({
        status: "applied",
        month: "2026-12",
        totalTopUpBytes: "1000",
      });
    expect(
      (await call("admin/traffic-top-ups", { body: topUp, cookie: admin }))
        .status,
    ).toBe(401);
    expect(
      (await call("admin/traffic-top-ups", { body: topUp, cookie: admin }))
        .status,
    ).toBe(404);
    expect(
      (await call("admin/traffic-top-ups", { body: topUp, cookie: admin }))
        .status,
    ).toBe(409);
    const ok = await call("admin/traffic-top-ups", {
      body: topUp,
      cookie: admin,
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({
      status: "applied",
      month: "2026-12",
      totalTopUpBytes: "1000",
    });
    expect(runtime.grantAdminTrafficTopUp).toHaveBeenLastCalledWith(
      actor,
      topUp,
    );
  } finally {
    await app.close();
  }
});
