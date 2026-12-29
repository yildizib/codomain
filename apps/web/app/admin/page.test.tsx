import { Window } from "happy-dom";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AdminSignInPage from "./page";
import AdminSetupPage from "./setup/page";
import { PanelIntlProvider } from "../../src/i18n/provider";
import { AdministrativeActions } from "./administrative-actions";
import { ScopedRecovery } from "./scoped-recovery";
import { OperatorHealth } from "./operator-health";
import { Suspensions } from "./suspensions";
import { ExportRestrictions } from "./export-restrictions";
import { Limits } from "./limits";
import { Maintenance } from "./maintenance";
import { SmtpSettings } from "./smtp-settings";
import { MailDelivery } from "./mail-delivery";
import { MailTemplates } from "./mail-templates";
import { AnnouncementDrafts } from "./announcement-drafts";
import { AnnouncementAudience } from "./announcement-audience";
import { AnnouncementReport } from "./announcement-report";

const fetchReply = vi.fn<typeof fetch>();
const retentionReply = vi.fn<typeof fetch>();
const accountsReply = vi.fn<typeof fetch>();
const supportReply = vi.fn<typeof fetch>();
vi.mock("../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/api-client")>();
  return {
    createPanelApi: () => {
      const client = original.createPanelApi("http://localhost");
      client.use({
        onRequest: ({ request }) =>
          request.url.endsWith("/admin/notification-retention")
            ? retentionReply(request)
            : new URL(request.url).pathname.startsWith("/api/v1/admin/accounts")
              ? accountsReply(request)
              : new URL(request.url).pathname.startsWith(
                    "/api/v1/admin/support",
                  )
                ? supportReply(request)
                : fetchReply(request),
      });
      return client;
    },
  };
});

let window: Window;
let root: Root;
beforeEach(() => {
  window = new Window({ url: "http://localhost/admin" });
  window.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", window);
  vi.stubGlobal("self", window);
  vi.stubGlobal("document", window.document);
  vi.stubGlobal("FormData", window.FormData);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fetchReply.mockReset();
  retentionReply.mockReset().mockResolvedValue(Response.json({ days: 90 }));
  accountsReply.mockReset().mockImplementation(async () => Response.json([]));
  supportReply
    .mockReset()
    .mockImplementation(async () => Response.json({}, { status: 404 }));
});
afterEach(async () => {
  await act(async () => root.unmount());
  await window.happyDOM.close();
  vi.unstubAllGlobals();
});

async function mount(page: ReactElement) {
  root = createRoot(document.querySelector("div")!);
  await act(async () => root.render(page));
}

async function submit(fields: Record<string, string> = {}) {
  await act(async () => {
    for (const [name, value] of Object.entries(fields))
      document.querySelector<HTMLInputElement>(`input[name=${name}]`)!.value =
        value;
    document.querySelector<HTMLFormElement>("form")!.requestSubmit();
  });
}

const credential = { email: "admin@example.test", password: "Fixture123" };

async function clickButton(name: string) {
  const button = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === name,
  );
  expect(button).toBeDefined();
  await act(async () => button?.click());
}

async function authorizeRecovery() {
  const target = {
    scope: "version",
    accountId: crypto.randomUUID(),
    siteId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
  };
  const hashes = {
    backupManifestSha256: "a".repeat(64),
    previewSha256: "b".repeat(64),
  };
  const expiresAt = "2026-12-16T10:00:00.000Z";
  const challengeId = crypto.randomUUID();
  const authorizationId = crypto.randomUUID();
  const command = {
    kind: "scoped-restore",
    target,
    ...hashes,
    reason: "Sürümü doğrula",
  };
  fetchReply
    .mockImplementationOnce(async (request) => {
      expect(new URL((request as Request).url).pathname).toBe(
        "/api/v1/admin/recovery/preview",
      );
      expect(await (request as Request).json()).toEqual({
        previewSha256: hashes.previewSha256,
      });
      return Response.json({
        target,
        ...hashes,
        point: crypto.randomUUID(),
        expiresAt,
        currentAccountPresent: null,
        sites: [
          {
            siteId: target.siteId,
            currentHostname: "example",
            archivedHostname: "example",
            currentSiteState: "online",
            archivedSiteState: "online",
            currentLiveVersionId: target.versionId,
            archivedLiveVersionId: target.versionId,
            minimumVersionFloor: 7,
            draftFiles: null,
            versions: [
              {
                id: target.versionId,
                currentNumber: 1,
                archivedNumber: 1,
                files: {
                  added: ["index.html"],
                  removed: ["current-only.html"],
                  replaced: [],
                },
              },
            ],
          },
        ],
      });
    })
    .mockImplementationOnce(async (request) => {
      expect(new URL((request as Request).url).pathname).toBe(
        "/api/v1/admin/actions/begin",
      );
      expect(await (request as Request).json()).toEqual({
        command,
        password: credential.password,
      });
      return Response.json({ challengeId, expiresAt });
    })
    .mockImplementationOnce(async (request) => {
      expect(new URL((request as Request).url).pathname).toBe(
        "/api/v1/admin/actions/confirm",
      );
      expect(await (request as Request).json()).toEqual({
        command,
        challengeId,
        code: "123456",
      });
      return Response.json({
        accepted: true,
        restoreAuthorization: { id: authorizationId, expiresAt },
      });
    });
  await mount(<ScopedRecovery language="tr" />);
  await submit({ digest: hashes.previewSha256 });
  const impact = document.body.textContent;
  const carriedToApproval = inputValues();
  await submit({ reason: command.reason, password: credential.password });
  const carriedToCode = inputValues();
  await submit({ code: "123456" });
  return {
    target,
    command,
    authorizationId,
    impact,
    carriedToApproval,
    carriedToCode,
  };
}

const inputValues = () =>
  Array.from(document.querySelectorAll("input"), ({ value }) => value);

const recoveryStatus = () =>
  document.querySelector('[role="status"]')?.textContent;
const applyRecovery = "Geri yüklemeyi başlat";
const backupId = "7b5781ed-d27c-42a4-b178-24b685bd3575";

function replyToRecovery(path: string, reply: () => Response) {
  fetchReply.mockImplementationOnce(async (request) => {
    expect(new URL((request as Request).url).pathname).toBe(
      `/api/v1/admin/recovery/${path}`,
    );
    return reply();
  });
}

it("renders the verified recovery impact and submits exactly the reviewed command for OTP", async () => {
  const { impact, target } = await authorizeRecovery();
  for (const expected of [
    "current-only.html",
    "index.html",
    target.versionId,
    "Yayında",
  ])
    expect(impact).toContain(expected);
  expect(recoveryStatus()).toContain("Henüz veri geri yüklenmedi.");
  expect(fetchReply).toHaveBeenCalledTimes(3);
});

it("starts every recovery step with empty fields", async () => {
  const { carriedToApproval, carriedToCode } = await authorizeRecovery();
  expect(carriedToApproval).toEqual(["", ""]);
  expect(carriedToCode).toEqual([""]);
});

it("applies the authorized recovery once and follows it to its recorded outcome", async () => {
  const { command, authorizationId } = await authorizeRecovery();
  vi.useFakeTimers();
  try {
    let requestId: string | undefined;
    fetchReply.mockImplementationOnce(async (request) => {
      expect(new URL((request as Request).url).pathname).toBe(
        "/api/v1/admin/recovery/apply",
      );
      const body = await (request as Request).json();
      requestId = body.requestId;
      expect(body).toEqual({
        command,
        authorizationId,
        requestId: expect.stringMatching(/^[a-f0-9-]{36}$/),
      });
      return Response.json({ status: "queued" });
    });
    await clickButton(applyRecovery);
    expect(recoveryStatus()).toContain("sıraya alındı");
    fetchReply.mockImplementationOnce(async (request) => {
      expect(await (request as Request).json()).toEqual({ requestId });
      return Response.json({ status: "running" });
    });
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(recoveryStatus()).toContain("sürüyor");
    expect(document.body.textContent).not.toContain(applyRecovery);
    replyToRecovery("status", () =>
      Response.json({ status: "succeeded", backupId }),
    );
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(recoveryStatus()).toContain("tamamlandı");
    expect(recoveryStatus()).toContain(backupId);
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(fetchReply).toHaveBeenCalledTimes(6);
  } finally {
    vi.useRealTimers();
  }
});

it("lets the administrator try again only when no data was replaced", async () => {
  await authorizeRecovery();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  replyToRecovery("apply", () => Response.json({}, { status: 409 }));
  await clickButton(applyRecovery);
  expect(document.querySelector('[role="alert"]')?.textContent).toContain(
    "Hiçbir istek gönderilmedi",
  );
  replyToRecovery("apply", () => Response.json({ status: "queued" }));
  replyToRecovery("status", () => Response.json({ status: "failed" }));
  await clickButton(applyRecovery);
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  vi.useRealTimers();
  expect(document.querySelector('[role="alert"]')?.textContent).toContain(
    "Geri yükleme başarısız oldu",
  );
  replyToRecovery("apply", () => Response.json({ status: "running" }));
  await clickButton(applyRecovery);
  expect(recoveryStatus()).toContain("sürüyor");
});

it("never repeats an apply request whose outcome is unknown", async () => {
  const { authorizationId } = await authorizeRecovery();
  replyToRecovery("apply", () => {
    throw new TypeError("Connection lost");
  });
  await clickButton(applyRecovery);
  const alert = () => document.querySelector('[role="alert"]')?.textContent;
  expect(alert()).toContain("Sonuç bilinmiyor");
  expect(alert()).toContain(authorizationId);
  expect(document.body.textContent).not.toContain(applyRecovery);
  expect(fetchReply).toHaveBeenCalledTimes(4);
  replyToRecovery("status", () => Response.json({ status: "unknown" }));
  await clickButton("Sonucu yeniden denetle");
  expect(alert()).toContain("Sonuç bilinmiyor");
  replyToRecovery("status", () =>
    Response.json({ status: "succeeded", backupId }),
  );
  await clickButton("Sonucu yeniden denetle");
  expect(recoveryStatus()).toContain(backupId);
});

it("submits scoped export restrictions and shows the localized response", async () => {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    expect(new URL(request.url).pathname).toBe(
      "/api/v1/admin/export-restrictions",
    );
    expect(await request.json()).toEqual({
      accountId,
      siteId,
      action: "restrict",
      reason: "Fixture reason",
    });
    return Response.json({ accepted: true });
  });
  await mount(<ExportRestrictions language="tr" />);
  await submit({ accountId: "invalid", siteId, reason: "Fixture reason" });
  expect(fetchReply).not.toHaveBeenCalled();
  await submit({ accountId, siteId, reason: " Fixture reason " });
  expect(fetchReply).toHaveBeenCalledOnce();
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "değişikliği kabul edildi",
  );
});

it("shows announcement metrics and keeps publishing a Dashboard revision independent from email resend", async () => {
  const id = crypto.randomUUID();
  const endsAt = new Date(Date.now() + 60_000).toISOString();
  let version = 2;
  const requests: unknown[] = [];
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    const body = (await request.json()) as {
      version?: number;
      action?: string;
    };
    if (request.url.endsWith("/manage")) {
      requests.push(body);
      if (body.action === "apply-version") version = body.version!;
      return Response.json({ affected: 1 });
    }
    const counts = {
      views: 3,
      reads: 2,
      dismissals: 1,
      emailSent: 1,
      emailFailed: 0,
      emailPending: 0,
      emailSkipped: 1,
    };
    return Response.json({
      ...counts,
      endsAt,
      targets: 5,
      dashboardDelivered: 4,
      dashboardVersion: version,
      emailEnabled: true,
      readRate: 0.5,
      breakdown: [{ ...counts, version: 2, language: "tr" }],
    });
  });
  await mount(
    <AnnouncementReport
      language="en"
      draft={{
        id,
        version: 3,
        updatedAt: endsAt,
        content: {
          severity: "warning",
          translations: {
            en: { title: "Notice", body: "Maintenance." },
            tr: null,
          },
        },
      }}
    />,
  );
  await clickButton("Load delivery report");
  expect(document.body.textContent).toContain("Read rate50%");
  expect(document.querySelector("tbody")?.textContent).toContain("Turkish");
  expect(document.querySelector("a")?.getAttribute("href")).toBe(
    `/api/v1/admin/announcements/report.csv?id=${id}`,
  );
  await clickButton("Apply this draft to the Dashboard");
  expect(requests).toEqual([{ id, action: "apply-version", version: 3 }]);
  await clickButton("Resend email to eligible recipients");
  expect(requests.at(-1)).toEqual({ id, action: "resend-email", version: 3 });
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "Affected records: 1",
  );
});

it("validates audience filters and displays exact per-channel counts with a bounded sample", async () => {
  const requests: unknown[] = [];
  fetchReply.mockImplementation(async (input) => {
    requests.push(await (input as Request).json());
    return Response.json({
      matched: 75,
      dashboard: 50,
      email: 20,
      sample: [
        {
          accountId: crypto.randomUUID(),
          email: "owner@example.test",
          language: "tr",
          status: "active",
          dashboardEnabled: true,
          emailEnabled: true,
        },
      ],
    });
  });
  await mount(<AnnouncementAudience language="en" />);
  await submit({ emails: "invalid", "sites-min": "3", "sites-max": "1" });
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "Check the IDs",
  );
  expect(requests).toEqual([]);
  await submit({
    emails: "owner@example.test",
    "sites-min": "1",
    "sites-max": "3",
  });
  expect(requests).toEqual([
    { emails: ["owner@example.test"], sites: { min: 1, max: 3 } },
  ]);
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "Matched: 75 · Dashboard enabled: 50 · Email enabled: 20",
  );
  expect(document.querySelector("li")?.textContent).toContain(
    "owner@example.test · Turkish · Active",
  );
  fetchReply.mockRejectedValueOnce(new Error("network"));
  await submit();
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "The audience preview could not be loaded.",
  );
  expect(document.querySelector("li")).toBeNull();
});

it("schedules the reviewed announcement revision with the same filters as preview", async () => {
  const id = crypto.randomUUID();
  const updatedAt = new Date().toISOString();
  const requests: { path: string; body: unknown }[] = [];
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    requests.push({ path, body: await request.json() });
    return Response.json({
      id,
      version: 2,
      startsAt: updatedAt,
      endsAt: updatedAt,
      frozenRecipients: null,
    });
  });
  await mount(
    <AnnouncementAudience
      language="en"
      draft={{
        id,
        version: 2,
        updatedAt,
        content: {
          severity: "warning",
          translations: {
            en: { title: "Notice", body: "Maintenance." },
            tr: null,
          },
        },
      }}
    />,
  );
  await clickButton("Schedule announcement");
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "Enter an end time",
  );
  expect(requests).toEqual([]);
  await act(async () => {
    document.querySelector<HTMLInputElement>('input[name="endsAt"]')!.value =
      "2099-01-01T00:00";
    document.querySelector<HTMLInputElement>('input[name="emails"]')!.value =
      "owner@example.test";
  });
  await clickButton("Schedule announcement");
  expect(requests).toEqual([
    {
      path: "/api/v1/admin/announcements/schedule",
      body: expect.objectContaining({
        id,
        version: 2,
        targeting: "dynamic",
        audience: { emails: ["owner@example.test"] },
        channels: ["dashboard"],
        placements: ["notification"],
      }),
    },
  ]);
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "Announcement scheduled.",
  );
});

it("previews English fallback in the Turkish panel and restores a previous draft version", async () => {
  const id = crypto.randomUUID();
  const updatedAt = "2026-12-16T00:00:00Z";
  const content = {
    severity: "informational",
    translations: {
      en: { title: "Upcoming maintenance", body: "Brief interruption." },
      tr: null,
    },
  };
  const requests: unknown[] = [];
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.url.endsWith("/versions"))
      return Response.json([{ id, version: 1, updatedAt, content }]);
    const body: unknown = await request.json();
    requests.push(body);
    return Response.json({
      id,
      version: requests.length + 1,
      updatedAt,
      content,
    });
  });
  await mount(<AnnouncementDrafts language="tr" />);
  await act(async () => {
    document.querySelector<HTMLInputElement>('input[name="en-title"]')!.value =
      content.translations.en.title;
    document.querySelector<HTMLTextAreaElement>(
      'textarea[name="en-body"]',
    )!.value = content.translations.en.body;
  });
  await clickButton("Taslağı önizle");
  expect(document.querySelector("article")?.textContent).toContain(
    "Brief interruption.",
  );
  expect(requests).toEqual([]);
  await clickButton("Duyuru taslağını kaydet");
  expect(requests).toEqual([{ action: "create", content }]);
  await clickButton("Önceki sürümler");
  await clickButton("Yeni sürüm olarak geri yükle");
  expect(requests.at(-1)).toEqual({
    action: "rollback",
    id,
    expectedVersion: 2,
    version: 1,
  });
  expect(document.body.textContent).toContain("Sürüm 3");
});

it("previews both template parts and requests a test without a caller-selected recipient", async () => {
  const requests: { path: string; body: unknown }[] = [];
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    const body: unknown = await request.json();
    requests.push({ path, body });
    return path.endsWith("/preview")
      ? Response.json({
          subject: "Örnek konu",
          text: "Örnek metin",
          html: "<p>Örnek HTML</p>",
        })
      : Response.json({ status: "sent" });
  });
  await mount(<MailTemplates language="tr" />);
  await clickButton("Şablonu önizle");
  expect(document.body.textContent).toContain("Örnek konu");
  expect(document.body.textContent).toContain("Örnek metin");
  const preview = document.querySelector("iframe");
  expect(preview?.getAttribute("sandbox")).toBe("");
  expect(preview?.getAttribute("srcdoc")).toContain("<p>Örnek HTML</p>");
  await clickButton("Sınama e-postası gönder");
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "Sınama e-postası teslimat için kabul edildi.",
  );
  const body = { template: "verify-email", language: "tr" };
  expect(requests).toEqual([
    { path: "/api/v1/admin/mail/templates/preview", body },
    { path: "/api/v1/admin/mail/templates/test", body },
  ]);
});

it("loads delivery history, edits retry policy, and only sends the selected eligible quota IDs", async () => {
  const mailId = crypto.randomUUID();
  const otherMailId = crypto.randomUUID();
  const staleMailId = crypto.randomUUID();
  const attempt = {
    attemptId: crypto.randomUUID(),
    mailId,
    resendable: true,
    recipient: "owner@example.test",
    language: "tr",
    type: "quota-warning",
    template: "quota-notice",
    status: "failed",
    retryCount: 2,
    startedAt: "2026-12-15T09:00:00.000Z",
    finishedAt: "2026-12-15T09:01:00.000Z",
    nextAttemptAt: null,
    error: "smtp-rejected",
    responseCode: 550,
    messageId: "<quota-fixture>",
  };
  let submittedResend = false;
  const requests: { path: string; body: unknown }[] = [];
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (request.method === "POST") {
      const body: unknown = await request.json();
      requests.push({ path, body });
      if (path.endsWith("/resend")) {
        submittedResend = true;
        return Response.json({ queued: [mailId] });
      }
      return Response.json(body);
    }
    if (path.endsWith("/delivery-policy"))
      return Response.json({ retryMinutes: [1, 5, 15], retentionMonths: 6 });
    if (path.endsWith("/quota"))
      return Response.json([
        { ...attempt, resendable: !submittedResend },
        {
          ...attempt,
          attemptId: crypto.randomUUID(),
          resendable: !submittedResend,
          mailId: otherMailId,
          recipient: "other@example.test",
        },
        {
          ...attempt,
          attemptId: crypto.randomUUID(),
          resendable: false,
          mailId: staleMailId,
          recipient: "stale@example.test",
        },
      ]);
    return Response.json([
      {
        attemptId: crypto.randomUUID(),
        recipient: "admin@example.test",
        language: "en",
        template: "admin-sign-in-code",
        status: "failed",
        error: "smtp-temporary",
        responseCode: 451,
        messageId: "<admin-fixture>",
        startedAt: "2026-12-15T10:00:00.000Z",
        finishedAt: null,
      },
    ]);
  });
  await mount(<MailDelivery language="en" />);
  await clickButton("Refresh email delivery");
  expect(document.querySelector("caption")?.textContent).toBe(
    "Recent email delivery attempts",
  );
  expect(document.querySelector("tbody tr")?.textContent).toContain(
    "Administrator sign-in code",
  );
  expect(document.querySelector("tbody")?.textContent).toContain(
    "550 · Rejected",
  );
  expect(document.querySelectorAll('input[type="checkbox"]')).toHaveLength(2);

  await submit({ retryMinutes: "1,,5", retentionMonths: "9" });
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "Check the retry intervals",
  );
  expect(requests).toHaveLength(0);
  await submit({ retryMinutes: " 3, 8 ", retentionMonths: "9" });
  expect(requests).toEqual([
    {
      path: "/api/v1/admin/mail/delivery-policy",
      body: { retryMinutes: [3, 8], retentionMonths: 9 },
    },
  ]);
  await submit({ retryMinutes: "", retentionMonths: "9" });
  expect(requests.at(-1)?.body).toEqual({
    retryMinutes: [],
    retentionMonths: 9,
  });
  await act(async () => {
    for (const checkbox of document.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"]',
    ))
      checkbox.click();
  });
  await clickButton("Queue selected resends");
  expect(requests.at(-1)).toEqual({
    path: "/api/v1/admin/mail/quota/resend",
    body: { ids: [mailId, otherMailId] },
  });
  expect(document.body.textContent).toContain(
    "Queued: 1. No longer eligible: 1.",
  );
  expect(document.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
});

it("localizes loading failures and recovers when email settings and history become available", async () => {
  fetchReply.mockRejectedValue(new Error("Fixture network failure"));
  await mount(<MailDelivery language="tr" />);
  await clickButton("E-posta teslimatını yenile");
  expect(document.querySelector('[role="status"]')?.textContent).toContain(
    "yüklenemedi",
  );
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    "E-posta teslimat geçmişi yüklenemedi.",
  );
  fetchReply.mockImplementation(async (input) =>
    new URL((input as Request).url).pathname.endsWith("/delivery-policy")
      ? Response.json({ retryMinutes: [], retentionMonths: 6 })
      : Response.json([]),
  );
  await clickButton("E-posta teslimatını yenile");
  expect(document.body.textContent).toContain("Kayıtlı teslimat denemesi yok.");
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

it("clears the SMTP password after a failed external test and confirms a successful replacement", async () => {
  vi.stubGlobal("HTMLInputElement", window.HTMLInputElement);
  await mount(<SmtpSettings language="en" />);
  await act(async () => {
    const relay = document.querySelector<HTMLSelectElement>("select")!;
    relay.value = "external";
    relay.dispatchEvent(
      new window.Event("change", { bubbles: true }) as unknown as Event,
    );
  });
  fetchReply.mockImplementationOnce(async (request) => {
    expect(new URL((request as Request).url).pathname).toBe(
      "/api/v1/admin/smtp",
    );
    expect(await (request as Request).json()).toEqual({
      connection: {
        kind: "external",
        host: "relay.example.test",
        port: 587,
        transport: "starttls",
        auth: { username: "operator", password: "relay-fixture" },
      },
      sender: { name: "Codomain", address: "sender@example.test" },
      connectionTimeoutMs: 10_000,
    });
    return Response.json({}, { status: 503 });
  });
  const fields = {
    host: "relay.example.test",
    username: "operator",
    password: "relay-fixture",
    senderAddress: "sender@example.test",
  };
  await submit(fields);
  expect(
    document.querySelector<HTMLInputElement>('input[name="password"]')?.value,
  ).toBe("");
  expect(document.querySelector('[role="status"]')?.textContent).toMatch(
    /could not be activated/,
  );
  fetchReply.mockRejectedValueOnce(new Error("Network unavailable"));
  await submit(fields);
  expect(document.querySelector('[role="status"]')?.textContent).toMatch(
    /could not be activated/,
  );
  fetchReply.mockResolvedValueOnce(Response.json({ status: "changed" }));
  await submit(fields);
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "The tested settings are active.",
  );
  expect(document.querySelector('input[name="password"]')).toBeNull();
});

it("saves a platform default when the account field is blank", async () => {
  fetchReply.mockImplementationOnce(async (request) => {
    expect(await (request as Request).json()).toEqual({
      resource: "panel-sessions",
      accountId: null,
      value: 4,
      reason: "Adjust capacity",
    });
    return Response.json({ accepted: true });
  });
  await mount(<Limits language="en" />);
  document.querySelector<HTMLTextAreaElement>("textarea")!.value =
    "Adjust capacity";
  await submit({ value: "4" });
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "Limit saved.",
  );
});

it("schedules one maintenance surface and keeps both descriptions", async () => {
  fetchReply.mockImplementationOnce(async (request) => {
    expect(await (request as Request).json()).toMatchObject({
      surface: "publishing",
      window: {
        description: { en: "Publishing paused", tr: "Yayınlama duraklatıldı" },
      },
    });
    return Response.json({ accepted: true });
  });
  await mount(<Maintenance language="en" />);
  document.querySelector<HTMLSelectElement>("select")!.value = "publishing";
  document.querySelector<HTMLTextAreaElement>('textarea[name="en"]')!.value =
    "Publishing paused";
  document.querySelector<HTMLTextAreaElement>('textarea[name="tr"]')!.value =
    "Yayınlama duraklatıldı";
  await submit({ end: "2099-01-01T14:00" });
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "Maintenance settings saved.",
  );
});

it("submits a scoped suspension and reports acceptance", async () => {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  fetchReply.mockImplementationOnce(async (request) => {
    expect(await (request as Request).json()).toEqual({
      accountId,
      siteId,
      action: "suspend",
      reason: "Verify administration",
      endsAt: null,
    });
    return Response.json({ accepted: true });
  });
  await mount(<Suspensions language="en" />);
  document.querySelector<HTMLTextAreaElement>("textarea")!.value =
    "Verify administration";
  await submit({ accountId, siteId });
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "Suspension change accepted.",
  );
});

it("confirms the exact administrative deletion intent after requesting an email code", async () => {
  const accountId = crypto.randomUUID();
  const challengeId = crypto.randomUUID();
  const command = {
    kind: "account-deletion",
    action: "schedule",
    accountId,
    reason: "Verify administrative approval",
  };
  fetchReply
    .mockImplementationOnce(async (request) => {
      expect(await (request as Request).json()).toEqual({
        command,
        password: credential.password,
      });
      return Response.json({
        challengeId,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });
    })
    .mockImplementationOnce(async (request) => {
      expect(await (request as Request).json()).toEqual({
        command,
        challengeId,
        code: "123456",
      });
      return Response.json({ accepted: true });
    });
  await mount(<AdministrativeActions language="en" />);
  document.querySelector<HTMLTextAreaElement>("textarea")!.value =
    command.reason;
  await submit({ accountId, password: credential.password });
  expect(
    document.querySelector<HTMLInputElement>("input[name=password]"),
  ).toBeNull();
  expect(document.body.textContent).toContain(accountId);
  await submit({ code: "123456" });
  expect(document.querySelector('[role="status"]')?.textContent).toBe(
    "The action was applied.",
  );
});

it("presents unavailable services and the critical job backlog to operators", async () => {
  fetchReply.mockResolvedValueOnce(
    Response.json({
      observedAt: new Date().toISOString(),
      cpuLoad: [1, 2, 3],
      memory: { freeBytes: 1024, totalBytes: 2048 },
      disk: null,
      database: { status: "available", durationMs: 1 },
      redis: { status: "unavailable", durationMs: 8 },
      smtpConfiguration: { status: "unconfigured", durationMs: null },
      jobs: { pendingDispatches: 3, processing: 2, uncertain: 1 },
    }),
  );
  await mount(<OperatorHealth language="tr" />);
  await act(async () =>
    document.querySelector<HTMLButtonElement>("button")!.click(),
  );
  expect(document.body.textContent).toContain("Kullanılamıyor");
  expect(document.body.textContent).toContain("Kontrol gerektiren işler");
});
it("opens scoped support with a fresh email code, displays file attachments and returns to administration", async () => {
  fetchReply.mockResolvedValueOnce(Response.json({ accepted: true }));
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
  const site = { id, name: "Owner site", state: "online" };
  let open = false;
  let codeSent = false;
  supportReply.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (path.endsWith("/begin")) {
      expect(await request.json()).toEqual({
        email: "owner@example.test",
        reason: "Inspect a file",
      });
      if (!codeSent) {
        codeSent = true;
        return Response.json({}, { status: 429 });
      }
      return Response.json({ challengeId: id, expiresAt });
    }
    if (path.endsWith("/confirm")) {
      expect(await request.json()).toEqual({ challengeId: id, code: "123456" });
      open = true;
      return Response.json({ expiresAt });
    }
    if (path.endsWith("/end")) {
      open = false;
      return Response.json({ accepted: true });
    }
    if (!open) return Response.json({}, { status: 404 });
    if (path.endsWith(id))
      return Response.json({
        expiresAt,
        site,
        draft: { revision: 3, files: [{ path: "index.html", size: 25 }] },
        versions: [{ number: 1, description: "Saved", files: [] }],
      });
    return Response.json({ expiresAt, sites: [site] });
  });
  await mount(<AdminSignInPage />);
  const section = document.querySelector(
    "section[aria-labelledby=admin-support]",
  )!;
  const form = section.querySelector<HTMLFormElement>("form")!;
  await act(async () => {
    form.querySelector<HTMLInputElement>("input[name=email]")!.value =
      "owner@example.test";
    form.querySelector<HTMLTextAreaElement>("textarea")!.value =
      "Inspect a file";
    form.requestSubmit();
  });
  expect(section.textContent).toContain("recently requested");
  await act(async () => form.requestSubmit());
  expect(section.textContent).toContain("Check your administrator email");
  await act(async () => {
    form.querySelector<HTMLInputElement>("input[name=code]")!.value = "123456";
    form.requestSubmit();
  });
  expect(section.querySelector("[role=alert]")?.textContent).toContain(
    "Read-only support",
  );
  expect(document.querySelector("#administrators")).toBeNull();
  const click = async (name: string) =>
    act(async () => {
      [...section.querySelectorAll("button")]
        .find((button) => button.textContent === name)
        ?.click();
    });
  await click(site.name);
  expect(section.textContent).toContain("Draft — Revision 3");
  expect(section.querySelector("a[download]")?.getAttribute("href")).toBe(
    `/api/v1/admin/support/sites/${id}/file?path=index.html`,
  );
  await click("End support");
  expect(section.querySelector("[role=alert]")).toBeNull();
  expect(document.querySelector("#administrators")).toBeTruthy();
});

it("adds an independent administrator and surfaces when last-admin protection blocks a change", async () => {
  fetchReply.mockResolvedValueOnce(Response.json({ accepted: true }));
  const id = crypto.randomUUID();
  let added = false;
  accountsReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.method === "GET") {
      return Response.json(
        added
          ? [
              {
                id,
                email: credential.email,
                language: "en",
                verifiedAt: null,
                disabledAt: null,
              },
            ]
          : [],
      );
    }
    if (request.url.endsWith("/change")) {
      expect(await request.json()).toEqual({ id, action: "disable" });
      return Response.json({}, { status: 409 });
    }
    expect(await request.json()).toEqual({ ...credential, language: "en" });
    added = true;
    return Response.json({ accepted: true });
  });
  await mount(<AdminSignInPage />);
  const section = document.querySelector(
    "section[aria-labelledby=administrators]",
  )!;
  await act(async () => {
    for (const [name, value] of Object.entries(credential))
      section.querySelector<HTMLInputElement>(`input[name=${name}]`)!.value =
        value;
    section.querySelector<HTMLFormElement>("form")!.requestSubmit();
  });
  expect(section.textContent).toContain(
    `${credential.email} — Awaiting email verification`,
  );
  const disable = [...section.querySelectorAll("button")].find(
    (button) => button.textContent === "Disable",
  );
  await act(async () => disable?.click());
  expect(section.querySelector("[role=alert]")?.textContent).toContain(
    "last active administrator",
  );
});

it("loads and saves the retention of new notifications after administrator sign-in", async () => {
  fetchReply.mockResolvedValueOnce(Response.json({ accepted: true }));
  retentionReply
    .mockResolvedValueOnce(Response.json({ days: 90 }))
    .mockImplementationOnce(async (input) => {
      const request = input as Request;
      expect(request.method).toBe("POST");
      expect(await request.json()).toEqual({ days: 180 });
      return Response.json({ days: 180 });
    });
  await mount(<AdminSignInPage />);
  const input = document.querySelector<HTMLInputElement>("input[name=days]")!;
  expect(input.value).toBe("90");
  await act(async () => {
    input.value = "180";
    input.form?.requestSubmit();
  });
  expect(
    document.querySelector<HTMLInputElement>("input[name=days]")?.value,
  ).toBe("180");
  expect(document.body.textContent).toContain("Notification retention saved.");
});

it("finishes the setup only after SMTP and email verification, then presents the recovery codes", async () => {
  const recoveryCodes = ["recovery-code-one", "recovery-code-two"];
  fetchReply
    .mockResolvedValueOnce(Response.json({ accepted: true }))
    .mockResolvedValueOnce(Response.json({ status: "smtp-test-failed" }))
    .mockResolvedValueOnce(Response.json({ status: "code-sent" }))
    .mockResolvedValueOnce(Response.json({ recoveryCodes }));
  await mount(
    <PanelIntlProvider>
      <AdminSetupPage />
    </PanelIntlProvider>,
  );
  await submit({ token: "a".repeat(43) });
  const inputs = { ...credential, senderAddress: "notify@example.test" };
  await submit(inputs);
  expect(document.querySelector("[role=alert]")?.textContent).toContain(
    "SMTP test failed",
  );
  await submit(inputs);
  expect(document.querySelector("input[name=password]")).toBeNull();
  await submit({ code: "123456" });
  expect(
    [...document.querySelectorAll("ol code")].map((item) => item.textContent),
  ).toEqual(recoveryCodes);
  expect(document.querySelector("form")).toBeNull();
});

it("keeps normal sign-in in the email-code stage until verified and switches to recovery on SMTP failure", async () => {
  fetchReply
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ status: "otp-required" }))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ accepted: true }))
    .mockResolvedValueOnce(Response.json({ accepted: true }))
    .mockResolvedValueOnce(Response.json({ status: "mail-unavailable" }))
    .mockResolvedValueOnce(Response.json({ status: "signed-in" }));
  await mount(<AdminSignInPage />);
  await submit(credential);
  expect(document.querySelector("input[name=code]")).toBeTruthy();
  const resend = [...document.querySelectorAll("button")].find((button) =>
    button.textContent?.startsWith("Resend code"),
  );
  expect(resend?.disabled).toBe(true);
  await submit({ code: "111111" });
  expect(document.querySelector("[role=alert]")).toBeTruthy();
  await submit({ code: "123456" });
  expect(document.body.textContent).toContain(
    "Administrator access is active.",
  );
  await submit();
  await submit(credential);
  expect(document.querySelector("[role=alert]")?.textContent).toContain(
    "Email is unavailable.",
  );
  await act(async () =>
    document.querySelector<HTMLInputElement>("input[type=checkbox]")!.click(),
  );
  await submit({ ...credential, recovery: "b".repeat(43) });
  expect(document.body.textContent).toContain(
    "Administrator access is active.",
  );
});
