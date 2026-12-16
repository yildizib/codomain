import { expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import { createApiApplication } from "../apps/api/src/api.module";
import { createAccountRuntime } from "../apps/api/src/account-runtime";
import {
  readNotificationRetention,
  saveNotificationRetention,
} from "../modules/communications/src/infrastructure/notification-retention";
import {
  readNotificationPreferences,
  saveNotificationPreference,
} from "../modules/communications/src/infrastructure/customer-notification-preferences";

vi.mock("../apps/api/src/account-runtime", () => ({
  createAccountRuntime: vi.fn(),
}));

it("reads and saves onboarding only for the verified session owner", async () => {
  const panelOrigin = "https://panel.example.test";
  const token = "a".repeat(43);
  const proof = "fixture-proof";
  const owner = {
    id: "owner",
    onboardingStep: "site",
    onboardingStatus: "skipped",
    email: "owner@example.test",
    language: "en",
    passwordHash: "fixture-hash" as string | null,
    deletionDueAt: null as Date | null,
    administratorDeletion: false,
    suspendedAt: null as Date | null,
    suspensionEndsAt: null as Date | null,
  };
  const session = {
    sessionVersion: 4,
    authenticatedAt: 0,
    authenticationMethod: "password",
  };
  const verifyCredentials = vi.fn().mockResolvedValue({
    status: "verified",
    account: { id: owner.id, sessionVersion: 4 },
  });
  const now = new Date();
  const deadline = new Date(now.getTime() + 7 * 86_400_000);
  const challengeId = crypto.randomUUID();
  const beginOwnerDeletion = vi.fn().mockResolvedValue({
    status: "sent",
    id: challengeId,
    expiresAt: new Date(now.getTime() + 300_000),
  });
  const confirmOwnerDeletion = vi.fn(
    async ({ purpose, code }: { purpose: string; code: string }) => {
      if (code !== "123456") return { status: "rejected" };
      if (purpose === "schedule-deletion") {
        owner.deletionDueAt = deadline;
        return {
          status: "verified",
          result: { status: "scheduled", dueAt: deadline },
        };
      }
      owner.deletionDueAt = null;
      return { status: "verified", result: { status: "cancelled" } };
    },
  );
  const confirmOwnerExport = vi.fn().mockResolvedValue({
    status: "verified",
    result: { id: challengeId, status: "queued", requestedAt: now },
  });
  const listOwnerExports = vi.fn().mockResolvedValue([]);
  const openOwnerExport = vi.fn().mockResolvedValue({
    expiresAt: deadline,
    size: 3,
    handle: { createReadStream: () => Readable.from(["ZIP"]) },
  });
  const saveOnboarding = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const setProfileLanguage = vi.fn().mockResolvedValue(true);
  const notificationInbox = vi
    .fn()
    .mockResolvedValue({ unread: 0, notifications: [] });
  const updateNotificationInbox = vi.fn().mockResolvedValue(undefined);
  const customerActivity = vi.fn().mockResolvedValue([]);
  const adminId = "admin";
  const adminToken = "d".repeat(43);
  const findRetention = vi.fn().mockResolvedValue(null);
  const setRetention = vi.fn(async (row: object) => {
    findRetention.mockResolvedValue(row);
  });
  const settings = {
    getRepository: () => ({ findOneBy: findRetention, upsert: setRetention }),
  } as unknown as Parameters<typeof readNotificationRetention>[0];
  const findBy = vi.fn().mockResolvedValue([]);
  const upsert = vi.fn(async (row: object) => {
    findBy.mockResolvedValue([row]);
  });
  const manager = {
    getRepository: () => ({ findBy, upsert }),
  } as unknown as Parameters<typeof readNotificationPreferences>[0];
  vi.mocked(createAccountRuntime).mockResolvedValueOnce({
    panelOrigin,
    customerAccessOpen: async () => true,
    verifiedOwner: async (value: string) =>
      value === token ? { owner, session } : undefined,
    authentication: { verifyCredentials },
    recordPasswordFailure: vi.fn(),
    beginOwnerAction: beginOwnerDeletion,
    confirmOwnerDeletion,
    confirmOwnerExport,
    listOwnerExports,
    openOwnerExport,
    sessions: { matchesCsrf: (_: unknown, value: string) => value === proof },
    saveOnboarding,
    setProfileLanguage,
    notificationInbox,
    updateNotificationInbox,
    customerActivity,
    adminAccess: {
      active: async (token: string) => token === adminToken,
      authenticatedAdmin: async (token: string) =>
        token === adminToken ? adminId : undefined,
    },
    notificationRetention: () => readNotificationRetention(settings),
    saveNotificationRetention: (_: string, days: number) =>
      saveNotificationRetention(settings, days),
    notificationPreferences: (id: string) =>
      readNotificationPreferences(manager, id),
    saveNotificationPreference: (
      id: string,
      change: Parameters<typeof saveNotificationPreference>[2],
    ) => saveNotificationPreference(manager, id, change),
    beforeApplicationShutdown: vi.fn(),
    onApplicationShutdown: vi.fn(),
  } as unknown as Awaited<ReturnType<typeof createAccountRuntime>>);
  const app = await createApiApplication();
  try {
    await app.listen(0, "127.0.0.1");
    const url = `${await app.getUrl()}/api/v1/account/onboarding`;
    const cookie = `__Host-codomain-session=${token}`;
    const progress = { step: "connection", status: "active" };
    const post = (body: object, headers: Record<string, string> = {}) =>
      fetch(url, {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: panelOrigin,
          "X-CSRF-Token": proof,
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(body),
      });
    expect((await fetch(url)).status).toBe(401);
    const read = await fetch(url, { headers: { Cookie: cookie } });
    expect(read.headers.get("Cache-Control")).toBe("no-store");
    expect(await read.json()).toEqual({ step: "site", status: "skipped" });
    expect(
      (await post(progress, { Origin: "https://foreign.example.test" })).status,
    ).toBe(403);
    expect((await post(progress, { "X-CSRF-Token": "wrong" })).status).toBe(
      403,
    );
    expect((await post({ ...progress, accountId: "foreign" })).status).toBe(
      400,
    );
    expect(saveOnboarding).not.toHaveBeenCalled();
    expect(await (await post(progress)).json()).toEqual(progress);
    expect(saveOnboarding).toHaveBeenCalledWith(
      owner.id,
      4,
      "connection",
      "active",
    );
    expect((await post(progress)).status).toBe(401);
    const profile = url.replace(/onboarding$/, "profile");
    expect((await fetch(profile)).status).toBe(401);
    const profileRead = await fetch(profile, { headers: { Cookie: cookie } });
    expect(profileRead.headers.get("Cache-Control")).toBe("no-store");
    expect(await profileRead.json()).toEqual({
      email: owner.email,
      language: "en",
    });
    function changeProfile(body: object, csrfToken = proof) {
      return fetch(profile, {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: panelOrigin,
          "X-CSRF-Token": csrfToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    }
    expect((await changeProfile({ language: "tr" }, "wrong")).status).toBe(403);
    expect(
      (await changeProfile({ language: "tr", email: "foreign@example.test" }))
        .status,
    ).toBe(400);
    expect(setProfileLanguage).not.toHaveBeenCalled();
    expect(await (await changeProfile({ language: "tr" })).json()).toEqual({
      email: owner.email,
      language: "tr",
    });
    expect(setProfileLanguage).toHaveBeenCalledWith(owner.id, 4, "tr");
    const preferences = url.replace(/onboarding$/, "notification-preferences");
    expect((await fetch(preferences)).status).toBe(401);
    const readPreferences = await fetch(preferences, {
      headers: { Cookie: cookie },
    });
    expect(readPreferences.headers.get("Cache-Control")).toBe("no-store");
    const defaults = (await readPreferences.json()) as {
      type: string;
      channel: string;
      enabled: boolean;
      required: boolean;
    }[];
    expect(defaults).toContainEqual({
      type: "quota-warning",
      channel: "email",
      enabled: true,
      required: false,
    });
    function changePreference(body: object, csrfToken = proof) {
      return fetch(preferences, {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: panelOrigin,
          "X-CSRF-Token": csrfToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    }
    const optional = {
      type: "quota-warning",
      channel: "email",
      enabled: false,
    };
    expect((await changePreference(optional, "wrong")).status).toBe(403);
    expect(
      (await changePreference({ ...optional, accountId: "foreign" })).status,
    ).toBe(400);
    expect(
      (await changePreference({ ...optional, type: "quota-exhausted" })).status,
    ).toBe(403);
    expect(upsert).not.toHaveBeenCalled();
    expect(await (await changePreference(optional)).json()).toContainEqual({
      ...optional,
      required: false,
    });
    expect(upsert).toHaveBeenCalledWith({ accountId: owner.id, ...optional }, [
      "accountId",
      "type",
      "channel",
    ]);
    const inbox = url.replace(/onboarding$/, "notifications");
    const activity = url.replace(/onboarding$/, "activity");
    expect((await fetch(inbox)).status).toBe(401);
    expect((await fetch(activity)).status).toBe(401);
    expect(
      await (await fetch(activity, { headers: { Cookie: cookie } })).json(),
    ).toEqual([]);
    expect(customerActivity).toHaveBeenCalledWith(owner.id);
    expect(
      await (await fetch(inbox, { headers: { Cookie: cookie } })).json(),
    ).toEqual({ unread: 0, notifications: [] });
    function updateInbox(body: object, csrfToken = proof) {
      return fetch(inbox, {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: panelOrigin,
          "X-CSRF-Token": csrfToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    }
    expect((await updateInbox({ action: "read-all" }, "wrong")).status).toBe(
      403,
    );
    expect(
      (await updateInbox({ action: "read-all", accountId: "foreign" })).status,
    ).toBe(400);
    expect(updateNotificationInbox).not.toHaveBeenCalled();
    expect((await updateInbox({ action: "read-all" })).status).toBe(200);
    expect(updateNotificationInbox).toHaveBeenCalledWith(owner.id, {
      action: "read-all",
    });
    const retention = new URL("/api/v1/admin/notification-retention", url);
    const adminCookie = `__Host-codomain-admin-session=${adminToken}`;
    const postRetention = (
      days: number,
      origin = panelOrigin,
      sessionCookie = adminCookie,
    ) =>
      fetch(retention, {
        method: "POST",
        headers: {
          Origin: origin,
          Cookie: sessionCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ days }),
      });
    expect(
      (await fetch(retention, { headers: { Cookie: cookie } })).status,
    ).toBe(401);
    expect((await postRetention(180, panelOrigin, cookie)).status).toBe(401);
    expect(
      (await postRetention(180, "https://foreign.example.test")).status,
    ).toBe(403);
    expect((await postRetention(0)).status).toBe(400);
    const retentionRead = () =>
      fetch(retention, { headers: { Cookie: adminCookie } });
    expect(await (await retentionRead()).json()).toEqual({ days: 90 });
    expect(await (await postRetention(180)).json()).toEqual({ days: 180 });
    expect(await (await retentionRead()).json()).toEqual({ days: 180 });
    const privacy = new URL("/api/v1/account/privacy", url);
    const privacyRead = () => fetch(privacy, { headers: { Cookie: cookie } });
    const privacyPost = (
      action: "begin" | "confirm",
      body: object,
      headers: Record<string, string> = {},
    ) =>
      fetch(`${privacy.href}/deletion/${action}`, {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: panelOrigin,
          "X-CSRF-Token": proof,
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(body),
      });
    const requestDeletion = {
      purpose: "schedule-deletion",
      password: "Fixture123!",
    };
    expect((await fetch(privacy)).status).toBe(401);
    expect(await (await privacyRead()).json()).toEqual({
      deletionDueAt: null,
      suspended: false,
      administratorDeletion: false,
      reauthentication: "password",
    });
    expect(
      (await privacyPost("begin", requestDeletion, { "X-CSRF-Token": "wrong" }))
        .status,
    ).toBe(403);
    expect(
      (
        await privacyPost("begin", requestDeletion, {
          Origin: "https://foreign.example.test",
        })
      ).status,
    ).toBe(403);
    expect(
      (await privacyPost("begin", { purpose: "schedule-deletion" })).status,
    ).toBe(400);
    verifyCredentials.mockResolvedValueOnce({ status: "invalid-credentials" });
    expect((await privacyPost("begin", requestDeletion)).status).toBe(401);
    verifyCredentials.mockResolvedValueOnce({
      status: "rate-limited",
      retryAfter: 45,
    });
    expect(
      (await privacyPost("begin", requestDeletion)).headers.get("Retry-After"),
    ).toBe("45");
    expect(beginOwnerDeletion).not.toHaveBeenCalled();
    const begin = await privacyPost("begin", requestDeletion);
    expect(begin.status).toBe(200);
    expect((await begin.json()).id).toBe(challengeId);
    expect(beginOwnerDeletion).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: owner.id, credentialVersion: 4 }),
      "schedule-deletion",
      token,
    );
    const confirm = {
      purpose: "schedule-deletion",
      id: challengeId,
      code: "123456",
    };
    expect(
      (await privacyPost("confirm", { ...confirm, code: "0" })).status,
    ).toBe(400);
    expect(
      (await privacyPost("confirm", { ...confirm, code: "000000" })).status,
    ).toBe(401);
    expect(await (await privacyPost("confirm", confirm)).json()).toMatchObject({
      deletionDueAt: deadline.toISOString(),
    });
    expect((await post(progress)).status).toBe(403);
    expect((await privacyPost("begin", requestDeletion)).status).toBe(409);
    owner.administratorDeletion = true;
    expect(await (await privacyRead()).json()).toMatchObject({
      administratorDeletion: true,
    });
    expect(
      (await privacyPost("begin", { purpose: "cancel-deletion" })).status,
    ).toBe(403);
    owner.administratorDeletion = false;
    expect(
      (await privacyPost("begin", { purpose: "cancel-deletion" })).status,
    ).toBe(200);
    expect(
      await (
        await privacyPost("confirm", { ...confirm, purpose: "cancel-deletion" })
      ).json(),
    ).toMatchObject({ deletionDueAt: null });
    owner.passwordHash = null;
    expect(
      (await privacyPost("begin", { purpose: "schedule-deletion" })).status,
    ).toBe(403);
    session.authenticatedAt = Date.now();
    session.authenticationMethod = "google";
    expect(await (await privacyRead()).json()).toMatchObject({
      reauthentication: "verified-google",
    });
    expect(
      (await privacyPost("begin", { purpose: "schedule-deletion" })).status,
    ).toBe(200);
    const exportPath = `${privacy.href}/exports`;
    const exportPost = (
      action: "begin" | "confirm",
      body: object,
      csrf = proof,
    ) =>
      fetch(`${exportPath}/${action}`, {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: panelOrigin,
          "X-CSRF-Token": csrf,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    owner.suspendedAt = now;
    expect(await (await privacyRead()).json()).toMatchObject({
      suspended: true,
    });
    expect((await updateInbox({ action: "read-all" })).status).toBe(403);
    expect((await fetch(inbox, { headers: { Cookie: cookie } })).status).toBe(
      200,
    );
    expect((await exportPost("begin", {})).status).toBe(200);
    owner.suspensionEndsAt = new Date(0);
    expect(await (await privacyRead()).json()).toMatchObject({
      suspended: false,
    });
    expect((await updateInbox({ action: "read-all" })).status).toBe(200);
    owner.deletionDueAt = deadline;
    expect((await exportPost("begin", {}, "wrong")).status).toBe(403);
    expect(
      (await exportPost("begin", { password: "not accepted" })).status,
    ).toBe(400);
    expect((await exportPost("begin", {})).status).toBe(200);
    expect(beginOwnerDeletion).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accountId: owner.id,
      }),
      "export",
      token,
    );
    const exportProof = { id: challengeId, code: "123456" };
    expect(
      (await exportPost("confirm", { ...exportProof, code: "bad" })).status,
    ).toBe(400);
    confirmOwnerExport.mockResolvedValueOnce({ status: "unavailable" });
    expect((await exportPost("confirm", exportProof)).status).toBe(401);
    confirmOwnerExport.mockResolvedValueOnce({
      status: "verified",
      result: { status: "cooldown", retryAt: deadline },
    });
    expect((await exportPost("confirm", exportProof)).status).toBe(429);
    expect(
      await (await exportPost("confirm", exportProof)).json(),
    ).toMatchObject({ status: "queued" });
    expect((await fetch(exportPath)).status).toBe(401);
    expect(
      await (await fetch(exportPath, { headers: { Cookie: cookie } })).json(),
    ).toEqual([]);
    expect(listOwnerExports).toHaveBeenCalledWith(owner.id, deadline);
    const download = `${exportPath}/${challengeId}/download`;
    expect((await fetch(download)).status).toBe(401);
    expect(
      (
        await fetch(`${exportPath}/invalid/download`, {
          headers: { Cookie: cookie },
        })
      ).status,
    ).toBe(404);
    openOwnerExport.mockResolvedValueOnce(undefined);
    expect(
      (await fetch(download, { headers: { Cookie: cookie } })).status,
    ).toBe(404);
    const archive = await fetch(download, { headers: { Cookie: cookie } });
    expect(archive.headers.get("Content-Type")).toBe("application/zip");
    expect(archive.headers.get("Cache-Control")).toBe("private, no-store");
    expect(archive.headers.get("Content-Disposition")).toContain("attachment");
    expect(await archive.text()).toBe("ZIP");
  } finally {
    await app.close();
  }
});

it("enforces panel origin, localized errors and session CSRF over the account HTTP boundary", async () => {
  const panelOrigin = "https://panel.example.test";
  const policies = { terms: "terms-2026", privacy: "privacy-2026" };
  const secret = "a".repeat(43);
  const csrfToken = "b".repeat(43);
  const register = vi.fn().mockResolvedValue({ status: "registered" });
  const requestLink = vi.fn().mockResolvedValue({ status: "accepted" });
  const verifyEmail = vi.fn().mockResolvedValue(true);
  const resetPassword = vi
    .fn()
    .mockResolvedValue({ status: "reset", accountId: "customer" });
  const signIn = vi.fn().mockResolvedValue({ status: "verified", account: {} });
  const begin = vi.fn().mockResolvedValue({
    status: "issued",
    lifetime: 86400,
    verified: false,
    token: secret,
    csrfToken,
  });
  const signOut = vi.fn(
    async (_token: string, proof: string) => proof === csrfToken,
  );
  const invalidateAccount = vi.fn().mockResolvedValue(undefined);
  const beforeApplicationShutdown = vi.fn();
  const onApplicationShutdown = vi.fn();
  vi.mocked(createAccountRuntime).mockResolvedValueOnce({
    customerAccessOpen: vi.fn().mockResolvedValue(true),
    panelOrigin,
    policies,
    trustedProxy: "127.0.0.1",
    identity: { register, requestLink, verifyEmail, resetPassword },
    authentication: {
      verifyCredentials: signIn,
      signOut,
      read: vi.fn().mockResolvedValue({ verified: false }),
    },
    sessions: { csrfToken: () => csrfToken, invalidateAccount, touch: vi.fn() },
    login: { begin },
    recordPasswordFailure: vi.fn(),
    events: undefined,
    beforeApplicationShutdown,
    onApplicationShutdown,
  } as unknown as Awaited<ReturnType<typeof createAccountRuntime>>);
  const app = await createApiApplication();
  try {
    await app.listen(0, "127.0.0.1");
    const base = `${await app.getUrl()}/api/v1/account`;
    const cookie = { Cookie: `__Host-codomain-session=${secret}` };
    function post(
      route: string,
      body: object,
      headers: Record<string, string> = {},
    ) {
      return fetch(`${base}/${route}`, {
        method: "POST",
        headers: {
          Origin: panelOrigin,
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(body),
      });
    }
    const credentials = {
      email: "customer@example.test",
      password: "Example123",
    };
    const registration = { ...credentials, policies, language: "tr" };
    expect(
      await fetch(`${base}/policies`).then((response) => response.json()),
    ).toEqual(policies);
    expect(
      (
        await post("register", registration, {
          Origin: "https://another.example.test",
        })
      ).status,
    ).toBe(403);
    expect((await post("register", {})).status).toBe(400);
    expect(register).not.toHaveBeenCalled();
    expect(
      (
        await post("register", registration, {
          "X-Codomain-Client-IP": "203.0.113.4",
        })
      ).status,
    ).toBe(200);
    expect(register).toHaveBeenCalledWith(registration, "203.0.113.4");
    register.mockResolvedValueOnce({ status: "invalid-email" });
    const invalid = await post("register", registration, {
      "Accept-Language": "tr",
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      code: "INVALID_EMAIL",
      message: "Lütfen geçerli bir e-posta giriniz.",
    });
    register.mockResolvedValueOnce({ status: "policies-required" });
    expect((await post("register", registration)).status).toBe(400);
    register.mockResolvedValueOnce({ status: "invalid-password" });
    expect((await post("register", registration)).status).toBe(400);

    const address = { email: credentials.email };
    expect((await post("verification/resend", address)).status).toBe(200);
    expect(requestLink).toHaveBeenCalledWith(
      "verify-email",
      address.email,
      "127.0.0.1",
    );
    requestLink.mockResolvedValueOnce({
      status: "rate-limited",
      retryAfter: 24,
    });
    const limited = await post("password-reset/request", address);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("24");
    const link = { token: secret };
    expect((await post("verification/consume", link)).status).toBe(200);
    verifyEmail.mockResolvedValueOnce(false);
    expect((await post("verification/consume", link)).status).toBe(400);
    const reset = { ...link, password: credentials.password };
    resetPassword
      .mockResolvedValueOnce({ status: "invalid-password" })
      .mockResolvedValueOnce({ status: "invalid-link" });
    expect((await post("password-reset/consume", reset)).status).toBe(400);
    expect((await post("password-reset/consume", reset)).status).toBe(400);
    expect(invalidateAccount).not.toHaveBeenCalled();
    expect(
      (await post("password-reset/consume", reset)).headers.get("set-cookie"),
    ).toContain("Max-Age=0");
    expect(invalidateAccount).toHaveBeenCalledWith("customer");

    signIn
      .mockResolvedValueOnce({ status: "rate-limited", retryAfter: 60 })
      .mockResolvedValueOnce({ status: "invalid-credentials" });
    expect((await post("login", credentials)).status).toBe(429);
    expect((await post("login", credentials)).status).toBe(401);
    const login = await post("login", credentials);
    expect(login.headers.get("set-cookie")).toContain(
      "Secure; HttpOnly; SameSite=Lax",
    );
    expect(login.headers.get("cache-control")).toBe("no-store");
    expect(await login.json()).toEqual({ verified: false, csrfToken });
    expect(
      (await fetch(`${base}/session`, { headers: { Origin: panelOrigin } }))
        .status,
    ).toBe(401);
    expect(
      await fetch(`${base}/session`, {
        headers: { "Sec-Fetch-Site": "same-origin", ...cookie },
      }).then((response) => response.json()),
    ).toEqual({ verified: false, csrfToken });
    expect((await post("logout", {})).status).toBe(401);
    expect((await post("logout", {}, cookie)).status).toBe(403);
    expect(
      (await post("logout", {}, { ...cookie, "X-CSRF-Token": secret })).status,
    ).toBe(403);
    expect(
      (
        await post("logout", {}, { ...cookie, "X-CSRF-Token": csrfToken })
      ).headers.get("set-cookie"),
    ).toContain("Max-Age=0");
  } finally {
    await app.close();
  }
  expect(beforeApplicationShutdown).toHaveBeenCalledOnce();
  expect(onApplicationShutdown).toHaveBeenCalledOnce();
});
