import { expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import { createApiApplication } from "../apps/api/src/api.module";
import { createAccountRuntime } from "../apps/api/src/account-runtime";
import { readSupportFile } from "../apps/api/src/admin-support";

vi.mock("../apps/api/src/account-runtime", () => ({
  createAccountRuntime: vi.fn(),
}));
vi.mock("../apps/api/src/admin-support", () => ({
  readSupportFile: vi.fn().mockResolvedValue({ sha256: "fixture-hash" }),
  inspectSupportSite: vi.fn(),
  listSupportSites: vi.fn(),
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
  const sendMailTemplateTest = vi.fn().mockResolvedValue("sent");
  const saveAnnouncementDraft = vi.fn();
  const announcementVersions = vi.fn().mockResolvedValue([]);
  const scheduleAnnouncement = vi.fn();
  const manageAnnouncement = vi.fn();
  const announcementReport = vi.fn();
  const announcementCsv = vi.fn();
  const announcementAudience = vi
    .fn()
    .mockResolvedValue({ matched: 0, dashboard: 0, email: 0, sample: [] });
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
  const changeExportRestriction = vi.fn();
  const changeSuspension = vi
    .fn()
    .mockResolvedValueOnce("unauthorized")
    .mockResolvedValueOnce("not-found")
    .mockResolvedValueOnce("invalid")
    .mockResolvedValue("changed");
  const challengeId = crypto.randomUUID();
  const supportOwner = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30_000);
  const beginAdminAction = vi
    .fn()
    .mockResolvedValueOnce({ status: "denied" })
    .mockResolvedValueOnce({ status: "rate-limited", retryAfter: 30 })
    .mockResolvedValueOnce({ status: "mail-unavailable" })
    .mockResolvedValue({ status: "sent", challengeId, expiresAt });
  const confirmAdminAction = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce("not-found")
    .mockResolvedValueOnce("conflict")
    .mockResolvedValue("changed");
  const supportSite = {
    id: crypto.randomUUID(),
    name: "Test site",
    state: "online",
  };
  const begin = vi
    .fn()
    .mockResolvedValueOnce({ status: "denied" })
    .mockResolvedValueOnce({ status: "missing" })
    .mockResolvedValueOnce({ status: "active" })
    .mockResolvedValueOnce({ status: "mail-unavailable" })
    .mockResolvedValueOnce({ status: "cooldown", retryAt: expiresAt })
    .mockResolvedValue({ status: "sent", challengeId, expiresAt });
  const confirm = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockResolvedValue({ expiresAt });
  const use = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce({ expiresAt, result: [supportSite] })
    .mockResolvedValueOnce({ expiresAt, result: undefined })
    .mockResolvedValueOnce({
      expiresAt,
      result: { site: supportSite, draft: null, versions: [] },
    })
    .mockImplementation(async (_actor, inspect) => ({
      expiresAt,
      result: await inspect({}, supportOwner),
    }));
  const end = vi.fn();
  const streamSupportFile = vi.fn(() => Readable.from(["customer file"]));
  const logout = vi.fn();
  const mailPolicy = { retryMinutes: [1, 5], retentionMonths: 6 };
  const replaceSmtp = vi.fn().mockResolvedValue("changed");
  const changeMailDeliveryPolicy = vi.fn().mockResolvedValue(true);
  const resendQuotaMail = vi
    .fn()
    .mockImplementation(async (_actor, ids) => ({ queued: ids }));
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
    changeSuspension,
    changeExportRestriction,
    beginAdminAction,
    confirmAdminAction,
    operatorHealth: async () => ({ redis: { status: "available" } }),
    replaceSmtp,
    mailDeliveryPolicy: async () => mailPolicy,
    changeMailDeliveryPolicy,
    quotaMailHistory: async () => [],
    mailSubmissionHistory: async () => [],
    sendMailTemplateTest,
    announcementDrafts: async () => [],
    announcementVersions,
    scheduleAnnouncement,
    manageAnnouncement,
    announcementReport,
    announcementCsv,
    announcementAudience,
    saveAnnouncementDraft,
    resendQuotaMail,
    changeMaintenance: vi.fn().mockResolvedValue("changed"),
    changeAdminLimit: vi.fn().mockResolvedValue("changed"),
    adminSupport: { begin, confirm, use, end },
    streamSupportFile,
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
    const restrictionRoute = "admin/export-restrictions";
    const restriction = {
      action: "restrict",
      accountId: supportOwner,
      reason: "Fixture restriction",
    };
    expect(
      (await request(restrictionRoute, restriction, otpCookie)).status,
    ).toBe(401);
    expect(
      (
        await request(
          restrictionRoute,
          { ...restriction, reason: " " },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await request(
          restrictionRoute,
          restriction,
          sessionCookie,
          "https://other.example.test",
        )
      ).status,
    ).toBe(403);
    changeExportRestriction
      .mockResolvedValueOnce("not-found")
      .mockResolvedValueOnce("accepted");
    expect(
      (await request(restrictionRoute, restriction, sessionCookie)).status,
    ).toBe(404);
    expect(
      await (
        await request(restrictionRoute, restriction, sessionCookie)
      ).json(),
    ).toEqual({ accepted: true });
    expect(changeExportRestriction).toHaveBeenLastCalledWith(
      actor,
      restriction,
    );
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
    const support = "admin/support";
    const suspension = {
      accountId: crypto.randomUUID(),
      action: "suspend",
      endsAt: null,
      reason: "Verify managed access",
    };
    expect(
      (await request("admin/suspensions", suspension, setupCookie)).status,
    ).toBe(401);
    expect(
      (
        await request(
          "admin/suspensions",
          { ...suspension, reason: "" },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    for (const status of [401, 404, 400, 200])
      expect(
        (await request("admin/suspensions", suspension, sessionCookie)).status,
      ).toBe(status);
    expect(changeSuspension).toHaveBeenLastCalledWith(actor, suspension);
    expect((await request("admin/health", undefined, setupCookie)).status).toBe(
      401,
    );
    const health = await request("admin/health", undefined, sessionCookie);
    expect(health.headers.get("Cache-Control")).toBe("no-store");
    expect(await health.json()).toEqual({ redis: { status: "available" } });
    expect(
      (await request("admin/smtp", settings.smtp, setupCookie)).status,
    ).toBe(401);
    expect((await request("admin/smtp", {}, sessionCookie)).status).toBe(400);
    replaceSmtp
      .mockResolvedValueOnce("test-failed")
      .mockResolvedValueOnce("conflict")
      .mockResolvedValueOnce("unauthorized");
    for (const status of [503, 409, 401, 200])
      expect(
        (await request("admin/smtp", settings.smtp, sessionCookie)).status,
      ).toBe(status);
    const policyRoute = "admin/mail/delivery-policy";
    expect((await request(policyRoute, undefined, setupCookie)).status).toBe(
      401,
    );
    expect(
      await (await request(policyRoute, undefined, sessionCookie)).json(),
    ).toEqual(mailPolicy);
    expect(
      (
        await request(
          policyRoute,
          { ...mailPolicy, retryMinutes: [0] },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    changeMailDeliveryPolicy.mockResolvedValueOnce(false);
    expect((await request(policyRoute, mailPolicy, sessionCookie)).status).toBe(
      401,
    );
    expect((await request(policyRoute, mailPolicy, sessionCookie)).status).toBe(
      200,
    );
    expect(changeMailDeliveryPolicy).toHaveBeenLastCalledWith(
      actor,
      mailPolicy,
    );
    const history = await request("admin/mail/quota", undefined, sessionCookie);
    expect(history.headers.get("Cache-Control")).toBe("no-store");
    expect(await history.json()).toEqual([]);
    expect(
      (await request("admin/mail/submissions", undefined, setupCookie)).status,
    ).toBe(401);
    const submissions = await request(
      "admin/mail/submissions",
      undefined,
      sessionCookie,
    );
    expect(submissions.headers.get("Cache-Control")).toBe("no-store");
    expect(await submissions.json()).toEqual([]);
    const previewRoute = "admin/mail/templates/preview";
    const testRoute = "admin/mail/templates/test";
    const template = { template: "reset-password", language: "tr" };
    expect((await request(previewRoute, template, otpCookie)).status).toBe(401);
    expect(
      (
        await request(
          previewRoute,
          { ...template, language: "de" },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    const preview = await request(previewRoute, template, sessionCookie);
    expect(preview.headers.get("Cache-Control")).toBe("no-store");
    expect(await preview.json()).toMatchObject({
      subject: "Codomain parolanızı sıfırlayın",
      html: expect.stringContaining("https://example.invalid"),
    });
    expect(
      (
        await request(
          testRoute,
          template,
          sessionCookie,
          "https://other.example.test",
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await request(
          testRoute,
          { ...template, to: "other@example.test" },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    sendMailTemplateTest.mockResolvedValueOnce("unauthorized");
    expect((await request(testRoute, template, sessionCookie)).status).toBe(
      401,
    );
    expect(
      await (await request(testRoute, template, sessionCookie)).json(),
    ).toEqual({ status: "sent" });
    expect(sendMailTemplateTest).toHaveBeenLastCalledWith(actor, template);
    const draftRoute = "admin/announcements";
    const content = {
      severity: "informational",
      translations: { en: { title: "Notice", body: "Maintenance." }, tr: null },
    };
    const draft = {
      id: crypto.randomUUID(),
      version: 1,
      content,
      updatedAt: new Date().toISOString(),
    };
    const createDraft = { action: "create", content };
    expect((await request(draftRoute, undefined, otpCookie)).status).toBe(401);
    const draftList = await request(draftRoute, undefined, sessionCookie);
    expect(draftList.headers.get("Cache-Control")).toBe("no-store");
    expect(await draftList.json()).toEqual([]);
    expect(
      (await request(draftRoute, { action: "create" }, sessionCookie)).status,
    ).toBe(400);
    saveAnnouncementDraft
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ status: "missing" })
      .mockResolvedValueOnce({ status: "conflict" })
      .mockResolvedValueOnce({ status: "saved", draft });
    for (const status of [401, 404, 409]) {
      expect(
        (await request(draftRoute, createDraft, sessionCookie)).status,
      ).toBe(status);
    }
    expect(
      await (await request(draftRoute, createDraft, sessionCookie)).json(),
    ).toEqual(draft);
    expect(saveAnnouncementDraft).toHaveBeenLastCalledWith(actor, createDraft);
    const versionsRoute = `${draftRoute}/versions`;
    expect(
      (await request(versionsRoute, { id: "invalid" }, sessionCookie)).status,
    ).toBe(400);
    expect(
      await (
        await request(versionsRoute, { id: draft.id, before: 2 }, sessionCookie)
      ).json(),
    ).toEqual([]);
    expect(announcementVersions).toHaveBeenCalledWith(draft.id, 2);
    const scheduleRoute = `${draftRoute}/schedule`;
    const startsAt = new Date().toISOString();
    const endsAt = new Date(Date.now() + 60_000).toISOString();
    const schedule = {
      id: draft.id,
      version: 1,
      startsAt,
      endsAt,
      targeting: "dynamic",
      audience: {},
      channels: ["dashboard"],
      placements: ["notification"],
      dismissible: { banner: true, modal: false },
    };
    expect(
      (
        await request(
          scheduleRoute,
          { ...schedule, endsAt: startsAt },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    scheduleAnnouncement
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ status: "missing" })
      .mockResolvedValueOnce({ status: "conflict" })
      .mockResolvedValueOnce({ status: "expired" })
      .mockResolvedValueOnce({
        status: "scheduled",
        schedule: {
          id: draft.id,
          version: 1,
          startsAt,
          endsAt,
          frozenRecipients: null,
        },
      });
    for (const status of [401, 404, 409, 400, 200]) {
      expect(
        (await request(scheduleRoute, schedule, sessionCookie)).status,
      ).toBe(status);
    }
    const manageRoute = `${draftRoute}/manage`;
    const manage = { action: "resurface", id: draft.id, version: 1 };
    expect(
      (
        await request(
          manageRoute,
          { ...manage, action: "unknown" },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    manageAnnouncement
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ status: "missing" })
      .mockResolvedValueOnce({ status: "conflict" })
      .mockResolvedValueOnce({ status: "changed", affected: 1 });
    for (const status of [401, 404, 409]) {
      expect((await request(manageRoute, manage, sessionCookie)).status).toBe(
        status,
      );
    }
    expect(
      await (await request(manageRoute, manage, sessionCookie)).json(),
    ).toEqual({ affected: 1 });
    const reportRoute = `${draftRoute}/report`;
    expect(
      (await request(reportRoute, { id: "invalid" }, sessionCookie)).status,
    ).toBe(400);
    expect(
      (await request(reportRoute, { id: draft.id }, sessionCookie)).status,
    ).toBe(404);
    announcementReport.mockResolvedValueOnce({ targets: 2 });
    expect(
      await (
        await request(reportRoute, { id: draft.id }, sessionCookie)
      ).json(),
    ).toEqual({ targets: 2 });
    const csvRoute = `${reportRoute}.csv`;
    expect((await request(csvRoute, undefined, sessionCookie)).status).toBe(
      400,
    );
    expect(
      (await request(`${csvRoute}?id=${draft.id}`, undefined, sessionCookie))
        .status,
    ).toBe(404);
    announcementCsv.mockResolvedValueOnce(["account_id,channel\r\n"]);
    const csv = await request(
      `${csvRoute}?id=${draft.id}`,
      undefined,
      sessionCookie,
    );
    expect(csv.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(await csv.text()).toBe("account_id,channel\r\n");
    const audienceRoute = `${draftRoute}/audience`;
    expect((await request(audienceRoute, {}, otpCookie)).status).toBe(401);
    expect(
      (await request(audienceRoute, { emails: ["wrong"] }, sessionCookie))
        .status,
    ).toBe(400);
    expect(
      await (
        await request(audienceRoute, { languages: ["tr"] }, sessionCookie)
      ).json(),
    ).toEqual({ matched: 0, dashboard: 0, email: 0, sample: [] });
    expect(announcementAudience).toHaveBeenCalledExactlyOnceWith({
      languages: ["tr"],
    });
    const resendRoute = "admin/mail/quota/resend";
    const ids = [crypto.randomUUID()];
    expect(
      (await request(resendRoute, { ids: [] }, sessionCookie)).status,
    ).toBe(400);
    resendQuotaMail.mockResolvedValueOnce(undefined);
    expect((await request(resendRoute, { ids }, sessionCookie)).status).toBe(
      401,
    );
    expect(
      await (await request(resendRoute, { ids }, sessionCookie)).json(),
    ).toEqual({ queued: ids });
    expect(resendQuotaMail).toHaveBeenLastCalledWith(actor, ids);
    expect(
      (
        await request(
          "admin/maintenance",
          { surface: "live", window: null },
          sessionCookie,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await request(
          "admin/maintenance",
          { surface: "admin", window: null },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await request(
          "admin/limits",
          {
            resource: "panel-sessions",
            accountId: null,
            value: 0,
            reason: "Verify limit",
          },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await request(
          "admin/limits",
          {
            resource: "panel-sessions",
            accountId: null,
            value: 2,
            reason: "Verify limit",
          },
          sessionCookie,
        )
      ).status,
    ).toBe(200);
    const command = {
      kind: "end-sessions",
      target: { scope: "account", accountId: suspension.accountId },
      requirePasswordRenewal: false,
      reason: "Verify emergency session control",
    };
    const requestCode = { command, password: "Fixture123!" };
    expect(
      (await request("admin/actions/begin", requestCode, setupCookie)).status,
    ).toBe(401);
    expect(
      (
        await request(
          "admin/actions/begin",
          { ...requestCode, password: "" },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    for (const status of [401, 429, 503, 200]) {
      const outcome = await request(
        "admin/actions/begin",
        requestCode,
        sessionCookie,
      );
      expect(outcome.status).toBe(status);
      if (status === 429) expect(outcome.headers.get("Retry-After")).toBe("30");
    }
    expect(beginAdminAction).toHaveBeenLastCalledWith(
      { ...actor, token: session },
      command,
      requestCode.password,
      expect.any(String),
    );
    const actionProof = { command, challengeId, code: "123456" };
    expect(
      (
        await request(
          "admin/actions/confirm",
          { ...actionProof, code: "invalid" },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    for (const status of [401, 404, 409, 200])
      expect(
        (await request("admin/actions/confirm", actionProof, sessionCookie))
          .status,
      ).toBe(status);
    expect(confirmAdminAction).toHaveBeenLastCalledWith(
      { ...actor, token: session },
      command,
      challengeId,
      actionProof.code,
    );
    const supportSession = { ...actor, token: session };
    const supportTarget = {
      email: "owner@example.test",
      reason: "Inspect fixture",
    };
    expect(
      (await request(`${support}/begin`, supportTarget, setupCookie)).status,
    ).toBe(401);
    expect(
      (
        await request(
          `${support}/begin`,
          { ...supportTarget, reason: "" },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    for (const status of [401, 404, 409, 503])
      expect(
        (await request(`${support}/begin`, supportTarget, sessionCookie))
          .status,
      ).toBe(status);
    const limited = await request(
      `${support}/begin`,
      supportTarget,
      sessionCookie,
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(
      await (
        await request(`${support}/begin`, supportTarget, sessionCookie)
      ).json(),
    ).toEqual({ challengeId, expiresAt: expiresAt.toISOString() });
    expect(begin).toHaveBeenLastCalledWith(supportSession, supportTarget);
    expect((await request(support, undefined, sessionCookie)).status).toBe(404);
    expect(
      (
        await request(
          `${support}/confirm`,
          { challengeId, code: "x" },
          sessionCookie,
        )
      ).status,
    ).toBe(400);
    const proof = { challengeId, code: "123456" };
    expect(
      (await request(`${support}/confirm`, proof, sessionCookie)).status,
    ).toBe(401);
    expect(
      await (await request(`${support}/confirm`, proof, sessionCookie)).json(),
    ).toEqual({ expiresAt: expiresAt.toISOString() });
    expect(confirm).toHaveBeenLastCalledWith(
      supportSession,
      challengeId,
      "123456",
    );
    expect(
      await (await request(support, undefined, sessionCookie)).json(),
    ).toEqual({ expiresAt: expiresAt.toISOString(), sites: [supportSite] });
    expect(
      (await request(`${support}/sites/invalid`, undefined, sessionCookie))
        .status,
    ).toBe(404);
    expect(
      (
        await request(
          `${support}/sites/${crypto.randomUUID()}`,
          undefined,
          sessionCookie,
        )
      ).status,
    ).toBe(404);
    const sitePath = `${support}/sites/${supportSite.id}`;
    expect(
      await (await request(sitePath, undefined, sessionCookie)).json(),
    ).toEqual({
      expiresAt: expiresAt.toISOString(),
      site: supportSite,
      draft: null,
      versions: [],
    });
    expect(
      (await request(`${sitePath}/file`, undefined, sessionCookie)).status,
    ).toBe(404);
    const file = await request(
      `${sitePath}/file?path=index.html&version=1`,
      undefined,
      sessionCookie,
    );
    expect(file.headers.get("Content-Disposition")).toMatch(/^attachment;/);
    expect(file.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await file.text()).toBe("customer file");
    expect(readSupportFile).toHaveBeenCalledWith(
      {},
      supportOwner,
      supportSite.id,
      { path: "index.html", version: 1 },
    );
    expect(streamSupportFile).toHaveBeenCalledWith(
      supportOwner,
      "fixture-hash",
    );
    expect((await request(sitePath, {}, sessionCookie)).status).toBe(404);
    expect((await request(`${support}/end`, {}, sessionCookie)).status).toBe(
      200,
    );
    expect(end).toHaveBeenCalledExactlyOnceWith(supportSession);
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
