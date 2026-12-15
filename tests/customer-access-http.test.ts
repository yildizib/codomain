import { expect, it, vi } from "vitest";
import { createApiApplication } from "../apps/api/src/api.module";
import { createAccountRuntime } from "../apps/api/src/account-runtime";

vi.mock("../apps/api/src/account-runtime", () => ({
  createAccountRuntime: vi.fn(),
}));

const panelOrigin = "https://panel.example.test";
const id = "b91d7739-3188-4650-8916-824805ea8706";
const token = "a".repeat(43);
const sessionId = "a".repeat(64);
const csrf = "c".repeat(43);

it("keeps covered sign-in challenges, session inventory and Google linking on their authorized HTTP paths", async () => {
  const owner = {
    id,
    email: "owner@example.test",
    sessionVersion: 3,
    loginOtpEnabled: true,
  };
  const summary = {
    id: sessionId,
    expiresAt: 500_000,
    lastActivityAt: 1000,
    browser: "Fixture",
    ip: "192.0.2.9",
    device: "Desktop",
  };
  const google = {
    begin: vi.fn().mockResolvedValue({
      url: "https://accounts.google.com/o/oauth2/v2/auth",
      browser: token,
    }),
    finish: vi.fn().mockResolvedValue({ status: "linked" }),
  };
  const eligible = {
    grant: token,
    status: "session-limit",
    sessions: [summary],
  };
  const issued = {
    token,
    csrfToken: csrf,
    status: "issued",
    lifetime: 86_400,
    verified: true,
  };
  const login = {
    begin: vi.fn().mockResolvedValue({
      status: "otp-required",
      expiresAt: 400_000,
      resendAt: 160_000,
      id,
    }),
    submitCode: vi.fn().mockResolvedValue(eligible),
    replace: vi.fn().mockResolvedValue(issued),
    pending: vi.fn().mockResolvedValue(owner),
  };
  const challenges = {
    resend: vi.fn().mockResolvedValue({
      status: "resend",
      challenge: { codeExpiresAt: 400_000, resendAt: 160_000 },
    }),
  };
  const proof = vi
    .fn()
    .mockResolvedValue({ status: "verified", account: owner });
  const configureLoginOtp = vi.fn().mockResolvedValue(true);
  vi.mocked(createAccountRuntime).mockResolvedValueOnce({
    customerAccessOpen: vi.fn().mockResolvedValue(true),
    panelOrigin,
    google,
    login,
    challenges,
    admitRegistration: vi.fn().mockResolvedValue({ allowed: true }),
    authentication: { verifyCredentials: proof },
    verifiedOwner: vi.fn().mockResolvedValue({ owner, session: {} }),
    configureLoginOtp,
    sessions: {
      matchesCsrf: (_session: unknown, candidate: string) => candidate === csrf,
      list: vi.fn().mockResolvedValue([summary]),
      revocationKey: () => `fixture:${sessionId}`,
      revokeById: vi
        .fn()
        .mockImplementation(
          (account: string, selection: string) =>
            account === id && selection === sessionId,
        ),
      invalidateAccount: vi.fn().mockResolvedValue(undefined),
    },
    activity: { list: vi.fn().mockResolvedValue({ activity: [], alerts: [] }) },
  } as unknown as Awaited<ReturnType<typeof createAccountRuntime>>);
  const app = await createApiApplication();
  try {
    await app.listen(0, "127.0.0.1");
    const base = `${await app.getUrl()}/api/v1/account`;
    const headers = {
      Cookie: `__Host-codomain-session=${token}`,
      "X-CSRF-Token": csrf,
    };
    const otp = { Cookie: `__Host-codomain-login-otp=${id}` };
    const grant = { Cookie: `__Host-codomain-session-grant=${token}` };
    function request(
      route: string,
      body?: object,
      extra?: Record<string, string>,
    ) {
      return fetch(`${base}/${route}`, {
        method: body ? "POST" : "GET",
        headers: {
          Origin: panelOrigin,
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...extra,
        },
        body: body ? JSON.stringify(body) : null,
        redirect: "manual",
      });
    }

    expect((await request("sessions")).status).toBe(401);
    expect(
      await (await request("sessions", undefined, headers)).json(),
    ).toEqual({
      currentId: sessionId,
      loginOtpEnabled: true,
      sessions: [summary],
    });
    expect(
      (
        await request(
          "sessions/revoke",
          { id: sessionId },
          { Cookie: headers.Cookie },
        )
      ).status,
    ).toBe(403);
    expect(
      (await request("sessions/revoke", { id: "b".repeat(64) }, headers))
        .status,
    ).toBe(403);
    expect(
      (await request("sessions/revoke", { id: sessionId }, headers)).status,
    ).toBe(200);
    expect((await request("sign-in-activity")).status).toBe(401);
    expect((await request("sign-in-activity", undefined, headers)).status).toBe(
      200,
    );
    expect(
      (await request("otp/settings", { enabled: true }, headers)).status,
    ).toBe(200);
    expect(configureLoginOtp).not.toHaveBeenCalled();
    expect(
      (await request("otp/settings", { enabled: false }, headers)).headers.get(
        "set-cookie",
      ),
    ).toContain("Max-Age=0");
    expect(configureLoginOtp).toHaveBeenCalledExactlyOnceWith(id, 3, false);

    expect(
      (await request("login/otp/verify", { code: "invalid" }, otp)).status,
    ).toBe(400);
    expect((await request("login/otp/verify", { code: "123456" })).status).toBe(
      401,
    );
    challenges.resend.mockResolvedValueOnce({
      status: "cooldown",
      retryAfter: 20,
    });
    const cooling = await request("login/otp/resend", {}, otp);
    expect(cooling.status).toBe(429);
    expect(cooling.headers.get("retry-after")).toBe("20");
    challenges.resend.mockResolvedValueOnce({ status: "unavailable" });
    expect((await request("login/otp/resend", {}, otp)).status).toBe(401);
    expect(
      (await request("login/otp/resend", {}, otp)).headers.get("set-cookie"),
    ).toContain("Max-Age=300");
    expect(
      (await request("login/otp/verify", { code: "123456" }, otp)).headers.get(
        "set-cookie",
      ),
    ).toContain("__Host-codomain-session-grant=");
    expect(
      await (await request("login/sessions", undefined, grant)).json(),
    ).toEqual({ status: "session-limit", sessions: [summary] });
    expect(
      (
        await request("login/sessions/replace", { id: sessionId }, grant)
      ).headers.get("set-cookie"),
    ).toContain("__Host-codomain-session=");

    const input = { kind: "link", password: "Verified123" };
    expect(
      (await request("google/start", input, { Cookie: headers.Cookie })).status,
    ).toBe(403);
    proof.mockResolvedValueOnce({ status: "invalid-credentials" });
    expect((await request("google/start", input, headers)).status).toBe(401);
    const link = await request("google/start", input, headers);
    expect(link.status).toBe(200);
    expect(link.headers.get("set-cookie")).toContain("__Host-codomain-google=");
    expect(google.begin).toHaveBeenCalledWith({
      kind: "link",
      ownerId: id,
      credentialVersion: 3,
    });
    const noCookie = await request("google/callback?state=state&code=valid");
    expect(noCookie.headers.get("location")).toBe(
      `${panelOrigin}/account#google=invalid`,
    );
    expect(google.finish).not.toHaveBeenCalled();
    const googleHeaders = {
      Cookie: `${headers.Cookie}; __Host-codomain-google=${token}`,
    };
    const linked = await request(
      "google/callback?state=state&code=valid",
      undefined,
      googleHeaders,
    );
    expect(linked.headers.get("location")).toBe(
      `${panelOrigin}/account#google=linked`,
    );
    expect(linked.headers.get("referrer-policy")).toBe("no-referrer");
    google.finish.mockResolvedValueOnce({
      status: "existing",
      account: owner,
      remember: true,
    });
    const challenge = await request(
      "google/callback?state=state&code=valid",
      undefined,
      googleHeaders,
    );
    expect(challenge.headers.get("location")).toContain("#google=otp-required");
    expect(challenge.headers.get("set-cookie")).toContain(
      "__Host-codomain-login-otp=",
    );
    expect(login.begin).toHaveBeenLastCalledWith(
      owner,
      expect.objectContaining({ method: "google", remember: true }),
    );
  } finally {
    await app.close();
  }
});
