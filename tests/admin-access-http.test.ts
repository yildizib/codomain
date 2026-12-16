import { expect, it, vi } from "vitest";
import { createApiApplication } from "../apps/api/src/api.module";
import { createAccountRuntime } from "../apps/api/src/account-runtime";

vi.mock("../apps/api/src/account-runtime", () => ({
  createAccountRuntime: vi.fn(),
}));

it("keeps setup, pending OTP and administrator session cookies isolated", async () => {
  const origin = "https://panel.example.test";
  const token = "a".repeat(43);
  const grant = "g".repeat(43);
  const otp = "o".repeat(43);
  const session = "s".repeat(43);
  const claim = vi.fn().mockResolvedValueOnce(grant);
  const prepare = vi
    .fn()
    .mockResolvedValueOnce("smtp-test-failed")
    .mockResolvedValueOnce("code-sent");
  const codes = Array.from({ length: 10 }, (_, index) =>
    String(index).repeat(43),
  );
  const finish = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockResolvedValue(codes);
  const password = vi
    .fn()
    .mockResolvedValueOnce({ status: "otp-required", token: otp })
    .mockResolvedValueOnce({ status: "mail-unavailable" })
    .mockResolvedValueOnce({ status: "signed-in", token: session })
    .mockResolvedValueOnce({ status: "rate-limited", retryAfter: 60 })
    .mockResolvedValue({ status: "denied" });
  const resend = vi
    .fn()
    .mockResolvedValueOnce({ status: "rate-limited", retryAfter: 59 })
    .mockResolvedValueOnce({ status: "otp-required" })
    .mockResolvedValue({ status: "denied" });
  const code = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce({ token: session });
  const actor = { adminId: crypto.randomUUID(), version: 0 };
  const target = {
    id: actor.adminId,
    email: "operator@example.test",
    language: "en",
    verifiedAt: new Date(),
    disabledAt: null,
  };
  const list = vi.fn().mockResolvedValue([target]);
  const create = vi.fn().mockResolvedValue("created");
  const change = vi.fn().mockResolvedValue("last-active");
  const logout = vi.fn();
  vi.mocked(createAccountRuntime).mockResolvedValueOnce({
    panelOrigin: origin,
    customerAccessOpen: vi.fn().mockResolvedValue(false),
    adminBootstrap: { claim },
    adminSetup: { prepare, finish },
    adminAccess: {
      password,
      code,
      resend,
      active: vi.fn().mockImplementation((candidate) => candidate === session),
      logout,
      authenticatedSession: async (candidate: string) =>
        candidate === session ? actor : undefined,
    },
    adminManagement: { list, create, change },
  } as unknown as Awaited<ReturnType<typeof createAccountRuntime>>);

  const app = await createApiApplication();
  try {
    await app.listen(0, "127.0.0.1");
    const url = `${await app.getUrl()}/api/v1`;
    function request(
      path: string,
      body?: object,
      cookie?: string,
      source = origin,
    ) {
      return fetch(`${url}/${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          Origin: source,
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : null,
      });
    }
    const setupCookie = `__Host-codomain-admin-setup=${grant}`;
    const otpCookie = `__Host-codomain-admin-otp=${otp}`;
    const sessionCookie = `__Host-codomain-admin-session=${session}`;
    const credential = {
      email: "operator@example.test",
      password: "Fixture123",
    };
    const settings = {
      ...credential,
      language: "en",
      smtp: {
        connection: { kind: "local" },
        sender: { name: "Codomain", address: "notify@example.test" },
        connectionTimeoutMs: 5000,
      },
    };

    expect((await request("account/login", credential)).status).toBe(503);
    expect((await request("account/register", credential)).status).toBe(503);
    expect(
      (
        await request(
          "admin/setup/claim",
          { token },
          undefined,
          "https://other.example.test",
        )
      ).status,
    ).toBe(403);
    expect(
      (await request("admin/setup/claim", { token: "invalid" })).status,
    ).toBe(400);
    const claimed = await request("admin/setup/claim", { token });
    expect(claimed.status).toBe(200);
    expect(claimed.headers.get("set-cookie")).toContain(
      `${setupCookie}; Path=/; Secure; HttpOnly;`,
    );
    expect(claimed.headers.get("cache-control")).toBe("no-store");
    expect((await request("admin/setup/claim", { token })).status).toBe(401);
    expect(
      (await request("admin/session", undefined, setupCookie)).status,
    ).toBe(401);
    expect(
      (await request("admin/setup/prepare", settings, sessionCookie)).status,
    ).toBe(401);
    expect((await request("admin/setup/prepare", {}, setupCookie)).status).toBe(
      400,
    );
    expect(
      await (
        await request("admin/setup/prepare", settings, setupCookie)
      ).json(),
    ).toEqual({ status: "smtp-test-failed" });
    expect(
      await (
        await request("admin/setup/prepare", settings, setupCookie)
      ).json(),
    ).toEqual({ status: "code-sent" });
    expect(
      (await request("admin/setup/finish", { code: "bad" }, setupCookie))
        .status,
    ).toBe(400);
    expect(
      (await request("admin/setup/finish", { code: "123456" }, setupCookie))
        .status,
    ).toBe(401);
    const completed = await request(
      "admin/setup/finish",
      { code: "123456" },
      setupCookie,
    );
    expect(await completed.json()).toEqual({ recoveryCodes: codes });
    expect(completed.headers.get("set-cookie")).toContain("Max-Age=0");

    expect((await request("admin/login", {})).status).toBe(400);
    const pending = await request("admin/login", credential);
    expect(await pending.json()).toEqual({ status: "otp-required" });
    expect(pending.headers.get("set-cookie")).toContain(otpCookie);
    expect((await request("admin/session", undefined, otpCookie)).status).toBe(
      401,
    );
    expect((await request("admin/login/resend", {}, setupCookie)).status).toBe(
      401,
    );
    const cooldown = await request("admin/login/resend", {}, otpCookie);
    expect(cooldown.status).toBe(429);
    expect(cooldown.headers.get("retry-after")).toBe("59");
    expect((await request("admin/login/resend", {}, otpCookie)).status).toBe(
      200,
    );
    expect((await request("admin/login/resend", {}, otpCookie)).status).toBe(
      401,
    );
    expect(
      (await request("admin/login/verify", { code: "123456" }, setupCookie))
        .status,
    ).toBe(401);
    expect(
      (await request("admin/login/verify", { code: "123456" }, otpCookie))
        .status,
    ).toBe(401);
    const signedIn = await request(
      "admin/login/verify",
      { code: "123456" },
      otpCookie,
    );
    expect(signedIn.headers.getSetCookie()).toEqual([
      expect.stringContaining(sessionCookie),
      expect.stringContaining("__Host-codomain-admin-otp=;"),
    ]);
    expect(
      (await request("admin/session", undefined, sessionCookie)).status,
    ).toBe(200);
    const accounts = "admin/accounts";
    const changeRoute = `${accounts}/change`;
    expect((await request(accounts, undefined, setupCookie)).status).toBe(401);
    const listReply = await request(accounts, undefined, sessionCookie);
    expect(await listReply.json()).toEqual([
      { ...target, verifiedAt: target.verifiedAt.toISOString() },
    ]);
    expect(list).toHaveBeenCalledExactlyOnceWith(actor);
    const add = { ...credential, language: "en" };
    expect(
      (
        await request(
          accounts,
          add,
          sessionCookie,
          "https://foreign.example.test",
        )
      ).status,
    ).toBe(403);
    expect(
      (await request(accounts, { ...add, email: "invalid" }, sessionCookie))
        .status,
    ).toBe(400);
    expect((await request(accounts, add, sessionCookie)).status).toBe(200);
    expect(create).toHaveBeenCalledExactlyOnceWith(actor, add);
    create.mockResolvedValueOnce("duplicate");
    expect((await request(accounts, add, sessionCookie)).status).toBe(409);
    const disable = { id: target.id, action: "disable" };
    expect(
      (await request(changeRoute, { ...disable, id: "invalid" }, sessionCookie))
        .status,
    ).toBe(400);
    expect((await request(changeRoute, disable, sessionCookie)).status).toBe(
      409,
    );
    expect(change).toHaveBeenCalledExactlyOnceWith(actor, target.id, "disable");
    change.mockResolvedValueOnce("missing").mockResolvedValueOnce("changed");
    expect((await request(changeRoute, disable, sessionCookie)).status).toBe(
      404,
    );
    expect((await request(changeRoute, disable, sessionCookie)).status).toBe(
      200,
    );
    expect(await (await request("admin/login", credential)).json()).toEqual({
      status: "mail-unavailable",
    });
    expect(
      (
        await request("admin/login", { ...credential, recoveryCode: token })
      ).headers.getSetCookie(),
    ).toContainEqual(expect.stringContaining(sessionCookie));
    expect((await request("admin/login", credential)).status).toBe(429);
    expect((await request("admin/login", credential)).status).toBe(401);
    const signedOut = await request("admin/logout", {}, sessionCookie);
    expect(signedOut.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(logout).toHaveBeenCalledWith(session);
  } finally {
    await app.close();
  }
});
