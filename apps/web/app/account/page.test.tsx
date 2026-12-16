import { Window } from "happy-dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AccountPage from "./page";
import type { OnboardingProgress } from "@codomain/contracts/account";

const fetchReply = vi.fn<typeof fetch>();

vi.mock("../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/api-client")>();
  return {
    createPanelApi: () => {
      const client = original.createPanelApi("http://localhost");
      client.use({
        onRequest: ({ request }) => fetchReply(request),
      });
      return client;
    },
  };
});

const policies = { terms: "terms-v1", privacy: "privacy-v1" };
const session = { verified: false, csrfToken: "c".repeat(43) };
const address = "customer@example.test";
const password = "Demo1234";
const token = "t".repeat(43);
const accepted = { accepted: true };
let loggedIn: typeof session | undefined;
let current: Window;
let root: Root;
let events: EventTarget | undefined;
let requireOtp: boolean;
let atLimit: boolean;
let showSettings: boolean;
let onboarding: OnboardingProgress;
let profileLanguage: "en" | "tr";
let jobStatus: "running" | "completed";
const ownedSession = {
  id: "a".repeat(64),
  expiresAt: 1_234_000,
  lastActivityAt: 1_000,
  device: "Fixture desktop",
  browser: "Fixture browser",
  ip: "192.0.2.1",
};
const codePending = {
  status: "otp-required",
  expiresAt: Date.now() + 300_000,
  resendAt: Date.now() - 10,
};

function reply(request: Request) {
  const path = new URL(request.url).pathname.replace("/api/v1/account/", "");
  switch (path) {
    case "privacy":
      return Response.json({
        deletionDueAt: null,
        reauthentication: "password",
      });
    case "privacy/exports":
      return Response.json([]);
    case "notifications":
      return Response.json({ unread: 0, notifications: [] });
    case "announcements":
      return Response.json([]);
    case "activity":
      return Response.json([]);
    case "notification-preferences":
      return Response.json([
        {
          type: "quota-warning",
          channel: "email",
          enabled: true,
          required: false,
        },
        {
          type: "quota-exhausted",
          channel: "dashboard",
          enabled: true,
          required: true,
        },
      ]);
    case "/api/v1/sites/lifecycle":
      return Response.json([
        { id: "site", name: "Atlas", state: "online" },
        { id: "trashed", name: "Old site", state: "trash" },
      ]);
    case "mcp-operations":
      return Response.json([{ status: jobStatus }, { status: "failed" }]);
    case "usage":
      return Response.json({
        totals: { confirmedBytes: "9007199254740993" },
        trafficNotices: [{ threshold: 80 }],
      });
    case "onboarding":
      return Response.json(onboarding);
    case "profile":
      return Response.json({ email: address, language: profileLanguage });
    case "policies":
      return Response.json(policies);
    case "sessions":
      return Response.json({
        sessions: showSettings ? [ownedSession] : [],
        loginOtpEnabled: false,
        currentId: "fixture",
      });
    case "sign-in-activity":
      return Response.json(
        showSettings
          ? {
              activity: [
                {
                  id: "activity",
                  method: "google",
                  outcome: "success",
                  recordedAt: new Date().toISOString(),
                  ip: "192.0.2.1",
                  device: "Desktop",
                  browser: "Fixture",
                },
              ],
              alerts: [
                {
                  id: "alert",
                  kind: "new-device",
                  recordedAt: new Date().toISOString(),
                  ip: "192.0.2.1",
                  device: "Desktop",
                  browser: "Fixture",
                },
              ],
            }
          : { activity: [], alerts: [] },
      );
    case "session":
      return loggedIn
        ? Response.json(loggedIn)
        : Response.json({}, { status: 401 });
    case "login":
      if (requireOtp) return Response.json(codePending);
      if (atLimit)
        return Response.json({
          status: "session-limit",
          sessions: [ownedSession],
        });
      loggedIn = session;
      return Response.json(loggedIn);
    case "login/otp/resend":
      return Response.json(codePending);
    case "login/otp/verify":
    case "login/sessions/replace":
      loggedIn = { ...session, verified: true };
      return Response.json(loggedIn);
    case "otp/settings":
      loggedIn = undefined;
      return Response.json(accepted);
    case "verification/consume":
      loggedIn = { ...session, verified: true };
      return Response.json(accepted);
    case "logout":
    case "password-reset/consume":
      loggedIn = undefined;
      return Response.json(accepted);
    default:
      return Response.json(accepted);
  }
}

function element<T extends Element>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`No element matches ${selector}.`);
  return found;
}

it("locks required notification channels and saves optional channels", async () => {
  loggedIn = { ...session, verified: true };
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (
      request.url.endsWith("/notification-preferences") &&
      request.method === "POST"
    ) {
      expect(request.headers.get("X-CSRF-Token")).toBe(session.csrfToken);
      const change = await request.json();
      expect(change).toEqual({
        type: "quota-warning",
        channel: "email",
        enabled: false,
      });
      return Response.json([{ ...change, required: false }]);
    }
    return reply(request);
  });
  await mount();
  const section = element("section[aria-labelledby=notification-preferences]");
  const [optional, required] = section.querySelectorAll("input");
  expect(required?.disabled).toBe(true);
  expect(required?.checked).toBe(true);
  expect(optional?.checked).toBe(true);
  await act(async () => optional?.click());
  expect(optional?.checked).toBe(false);
});

it("displays announcement placements and keeps read and dismiss actions separate", async () => {
  loggedIn = { ...session, verified: true };
  const id = crypto.randomUUID();
  const commands: unknown[] = [];
  const entry = {
    id,
    version: 2,
    severity: "warning",
    title: "Planned service update",
    body: "Some requests may be delayed.",
    placements: ["notification", "banner", "modal", "toast"],
    dismissible: { banner: true, modal: false },
    endsAt: new Date(Date.now() + 120_000).toISOString(),
    readAt: null as string | null,
    dismissedPlacements: [] as string[],
    resurfaced: 0,
  };
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (!request.url.endsWith("/account/announcements")) return reply(request);
    if (request.method === "GET") return Response.json([entry]);
    expect(request.headers.get("X-CSRF-Token")).toBe(session.csrfToken);
    const command = (await request.json()) as {
      action: string;
      placement: string;
    };
    commands.push(command);
    if (command.action === "read") entry.readAt = new Date().toISOString();
    if (command.action === "dismiss")
      entry.dismissedPlacements.push(command.placement);
    return Response.json({ updated: true });
  });
  await mount();
  expect(document.querySelector("dialog[open]")?.textContent).toContain(
    entry.title,
  );
  expect(document.querySelector('aside[role="status"]')?.textContent).toContain(
    entry.title,
  );
  const banner = element('aside[aria-label="Announcement banner"]');
  const dismiss = [...banner.querySelectorAll("button")].find(
    (button) => button.textContent === "Dismiss",
  );
  expect(dismiss).toBeDefined();
  await act(async () => dismiss?.click());
  expect(
    document.querySelector('aside[aria-label="Announcement banner"]'),
  ).toBeNull();
  await act(async () =>
    document.querySelector<HTMLButtonElement>("dialog button")?.click(),
  );
  expect(document.querySelector("dialog")).toBeNull();
  expect(document.querySelector('aside[role="status"]')).toBeNull();
  expect(commands).toEqual([
    { action: "dismiss", id, version: 2, placement: "banner" },
    { action: "read", id, version: 2 },
  ]);
  expect(
    document.querySelector('section[aria-labelledby="customer-announcements"]')
      ?.textContent,
  ).toContain(entry.title);
});

it("shows unread notifications, reads and deletes them, and renders private activity", async () => {
  loggedIn = { ...session, verified: true };
  const occurredAt = "2026-12-16T00:00:00.000Z";
  const id = crypto.randomUUID();
  const entry = {
    id,
    quota: {
      resource: "traffic",
      scope: "pool",
      siteId: null,
      threshold: 100,
      usedBytes: "100",
      limitBytes: "100",
    },
    occurredAt,
    readAt: null as string | null,
  };
  let deleted = false;
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.url.endsWith("/account/activity"))
      return Response.json([
        { id, siteId: id, channel: "mcp", action: "site.created", occurredAt },
      ]);
    if (!request.url.endsWith("/account/notifications")) return reply(request);
    if (request.method === "POST") {
      const command = await request.json();
      expect(request.headers.get("X-CSRF-Token")).toBe(session.csrfToken);
      if (command.action === "read") {
        expect(command.id).toBe(id);
        entry.readAt = occurredAt;
      } else {
        expect(command).toEqual({ action: "delete", id });
        deleted = true;
      }
    }
    return Response.json({
      unread: entry.readAt ? 0 : 1,
      notifications: deleted ? [] : [entry],
    });
  });
  await mount();
  expect(
    document.querySelector('[aria-labelledby="customer-activity"]')
      ?.textContent,
  ).toContain("Site created — Assistant");
  await act(async () => button("🔔 Notifications (Unread: 1)").click());
  expect(
    document.querySelector("#customer-notifications")?.textContent,
  ).toContain("Traffic quota — Account pool: 100%");
  await act(async () => button("Mark as read").click());
  expect(button("🔔 Notifications (Unread: 0)")).toBeDefined();
  await act(async () => button("Delete").click());
  expect(
    document.querySelector("#customer-notifications")?.textContent,
  ).toContain("No notifications.");
  entry.id = crypto.randomUUID();
  entry.readAt = null;
  deleted = false;
  await act(async () =>
    events?.dispatchEvent(new Event("notifications.changed")),
  );
  expect(document.body.textContent).toContain("New notification");
  await act(async () => button("Dismiss").click());
  expect(document.body.textContent).not.toContain("New notification");
});

function button(name: string) {
  const found = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === name,
  );
  if (!found) throw new Error("Expected a visible navigation button.");
  return found;
}

async function fillAndSubmit(fields: Record<string, string | boolean> = {}) {
  await act(async () => {
    for (const [name, value] of Object.entries(fields)) {
      const input = element<HTMLInputElement>(`input[name=${name}]`);
      if (typeof value === "boolean") input.checked = value;
      else input.value = value;
    }
    element<HTMLFormElement>("form").requestSubmit();
  });
}

async function mount(hash = "") {
  current.happyDOM.setURL(`http://localhost/account${hash}`);
  root = createRoot(element("div"));
  await act(async () => root.render(<AccountPage />));
}

it("shows owned site and job status in Turkish after verified sign-in", async () => {
  loggedIn = { ...session, verified: true };
  profileLanguage = "tr";
  await mount("?language=tr");
  const overview = element("section[aria-labelledby=customer-overview]");
  expect(overview.querySelector("h2")?.textContent).toBe("Genel bakış");
  expect(
    [...overview.querySelectorAll("dd")].map((item) => item.textContent),
  ).toEqual(["1", "0", "1", "1", "9.007.199.254.740.993", "1"]);
  expect(overview.querySelector('a[href="/sites/manage"]')?.textContent).toBe(
    "Siteleri yönet",
  );
  expect(window.localStorage.getItem("codomain-language")).toBe("tr");
});
it("requests an export using email verification and displays the owner download deadline", async () => {
  loggedIn = { ...session, verified: true };
  const id = crypto.randomUUID();
  const requestedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 86_400_000).toISOString();
  let ready = false;
  let limited = true;
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (!path.includes("/privacy/exports")) return reply(request);
    if (request.method === "GET")
      return Response.json(
        ready ? [{ id, requestedAt, expiresAt, status: "ready" }] : [],
      );
    expect(request.headers.get("X-CSRF-Token")).toBe(session.csrfToken);
    if (path.endsWith("/begin")) {
      expect(await request.json()).toEqual({});
      if (limited) {
        limited = false;
        return Response.json({}, { status: 429 });
      }
      return Response.json({ id, expiresAt });
    }
    expect(await request.json()).toEqual({ id, code: "123456" });
    ready = true;
    return Response.json({
      id,
      requestedAt,
      expiresAt: null,
      status: "queued",
    });
  });
  await mount();
  const exports = element("section[aria-labelledby=owner-exports]");
  const form = element<HTMLFormElement>(
    "section[aria-labelledby=owner-exports] form",
  );
  await act(async () => form.requestSubmit());
  expect(exports.textContent).toContain("recently requested");
  await act(async () => form.requestSubmit());
  expect(exports.textContent).toContain("Check your email");
  await act(async () => {
    element<HTMLInputElement>(
      "section[aria-labelledby=owner-exports] input[name=code]",
    ).value = "123456";
    form.requestSubmit();
  });
  const link = exports.querySelector("a");
  expect(link?.textContent).toBe("Download ZIP");
  expect(link?.getAttribute("href")).toBe(
    `/api/v1/account/privacy/exports/${id}/download`,
  );
  expect(exports.querySelector(`time[datetime="${expiresAt}"]`)).toBeTruthy();
});
it("schedules and cancels owner deletion through email verification and hides writes while pending", async () => {
  loggedIn = { ...session, verified: true };
  const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 300_000).toISOString();
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (path.endsWith("/account/notifications")) {
      return Response.json({
        unread: 1,
        notifications: [
          {
            id,
            occurredAt: new Date().toISOString(),
            readAt: null,
            supportStarted: true,
          },
        ],
      });
    }
    if (!path.includes("/privacy/deletion/")) return reply(request);
    expect(request.headers.get("X-CSRF-Token")).toBe(session.csrfToken);
    const body = await request.json();
    if (path.endsWith("/begin")) {
      if (body.purpose === "schedule-deletion") {
        expect(body).toEqual({
          purpose: "schedule-deletion",
          password: "Fixture123!",
        });
      } else expect(body).toEqual({ purpose: "cancel-deletion" });
      return Response.json({ id, expiresAt });
    }
    expect(body).toMatchObject({ id, code: "123456" });
    return Response.json({
      deletionDueAt: body.purpose === "schedule-deletion" ? due : null,
      reauthentication: "password",
    });
  });
  await mount();
  const privacy = element("section[aria-labelledby=owner-privacy]");
  const submit = async (field?: "password" | "code", value?: string) => {
    await act(async () => {
      const form = privacy.querySelector("form")!;
      if (field) {
        form.querySelector<HTMLInputElement>(`input[name=${field}]`)!.value =
          value!;
      }
      form.requestSubmit();
    });
  };
  await submit("password", "Fixture123!");
  expect(privacy.textContent).toContain("Check your email");
  await submit("code", "123456");
  expect(privacy.querySelector("time")?.dateTime).toBe(due);
  expect(privacy.textContent).toContain("read-only");
  const notices = element("#customer-notifications");
  expect(notices.textContent).toContain("started a read-only support session");
  expect(notices.querySelector("button")).toBeNull();
  expect(document.querySelector("#notification-preferences")).toBeNull();
  await submit();
  await submit("code", "123456");
  expect(privacy.querySelector("time")).toBeNull();
  expect(document.querySelector("#notification-preferences")).toBeTruthy();
});

it("uses the verified profile language and saves changes with CSRF", async () => {
  loggedIn = { ...session, verified: true };
  profileLanguage = "tr";
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.url.endsWith("/profile") && request.method === "POST") {
      expect(request.headers.get("X-CSRF-Token")).toBe(session.csrfToken);
      profileLanguage = ((await request.json()) as { language: "en" | "tr" })
        .language;
    }
    return reply(request);
  });
  await mount("?language=en");
  expect(element("main").getAttribute("lang")).toBe("tr");
  const select = element<HTMLSelectElement>('select[aria-label="Profil dili"]');
  await act(async () => {
    select.value = "en";
    select.dispatchEvent(
      new current.Event("change", { bubbles: true }) as unknown as Event,
    );
  });
  expect(element("main").getAttribute("lang")).toBe("en");
  expect(profileLanguage).toBe("en");
});
it("applies and remembers explicit appearance choices", async () => {
  window.localStorage.setItem("codomain-appearance", "dark");
  await mount();
  const appearance = element<HTMLSelectElement>(
    'select:has(option[value="system"])',
  );
  expect(appearance.value).toBe("dark");
  await act(async () => {
    appearance.value = "light";
    appearance.dispatchEvent(
      new current.Event("change", { bubbles: true }) as unknown as Event,
    );
  });
  expect(document.documentElement.dataset.appearance).toBe("light");
  expect(window.localStorage.getItem("codomain-appearance")).toBe("light");
  await act(async () => {
    appearance.value = "system";
    appearance.dispatchEvent(
      new current.Event("change", { bubbles: true }) as unknown as Event,
    );
  });
  expect(document.documentElement.dataset.appearance).toBeUndefined();
});

it("keeps site actions visible if the job report fails", async () => {
  loggedIn = { ...session, verified: true };
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.url.endsWith("/mcp-operations")) throw new Error("offline");
    return reply(request);
  });
  await mount();
  const overview = element("section[aria-labelledby=customer-overview]");
  expect(overview.textContent).toContain(
    "Job status is temporarily unavailable.",
  );
  expect(overview.querySelector('a[href="/sites/manage"]')?.textContent).toBe(
    "Manage sites",
  );
  expect(overview.querySelector("dd")?.textContent).toBe("1");
});
it("refreshes the overview from the authenticated jobs event", async () => {
  loggedIn = { ...session, verified: true };
  await mount();
  const overview = element("section[aria-labelledby=customer-overview]");
  expect(overview.textContent).toContain("Pending or running1");
  jobStatus = "completed";
  await act(async () => events?.dispatchEvent(new Event("jobs.changed")));
  expect(overview.textContent).toContain("Pending or running0");
});
it("resumes a skipped guide on return, restarts it, and saves completion", async () => {
  loggedIn = { ...session, verified: true };
  onboarding = { step: "connection", status: "skipped" };
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.url.endsWith("/onboarding") && request.method === "POST") {
      expect(request.headers.get("X-CSRF-Token")).toBe(session.csrfToken);
      onboarding = (await request.json()) as OnboardingProgress;
      return Response.json(onboarding);
    }
    return reply(request);
  });
  await mount();
  await act(async () => button("Resume guide").click());
  expect(onboarding).toEqual({ step: "connection", status: "active" });
  await act(async () => button("Skip guide").click());
  expect(onboarding).toEqual({ step: "connection", status: "skipped" });
  await act(async () => root.unmount());
  await mount();
  await act(async () => button("Restart guide").click());
  expect(onboarding).toEqual({ step: "intro", status: "active" });
  for (let i = 0; i < 5; i++) await act(async () => button("Next").click());
  await act(async () => button("Finish guide").click());
  expect(onboarding).toEqual({ step: "publish", status: "complete" });
  expect(document.body.textContent).toContain("You’ve completed the guide.");
});

beforeEach(() => {
  onboarding = { step: "intro", status: "active" };
  profileLanguage = "en";
  jobStatus = "running";
  current = new Window({ url: "http://localhost/account" });
  current.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", current);
  vi.stubGlobal("self", current);
  vi.stubGlobal("document", current.document);
  vi.stubGlobal("FormData", current.FormData);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        events = new EventTarget();
        events.addEventListener("error", () =>
          this.dispatchEvent(new Event("error")),
        );
        events.addEventListener("jobs.changed", () =>
          this.dispatchEvent(new Event("jobs.changed")),
        );
        events.addEventListener("notifications.changed", () =>
          this.dispatchEvent(new Event("notifications.changed")),
        );
      }
      close() {}
    },
  );
  events = undefined;
  loggedIn = undefined;
  requireOtp = false;
  atLimit = false;
  showSettings = false;
  fetchReply.mockReset().mockImplementation(async (input) => {
    if (!(input instanceof Request)) throw new Error("Expected a request.");
    return reply(input);
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  await current.happyDOM.close();
  vi.unstubAllGlobals();
});

it("registers with current policy versions and switches to the unverified session flow", async () => {
  await mount();
  await act(async () => button("Create account").click());
  await fillAndSubmit({ email: address, password, terms: true, privacy: true });
  expect(document.body.textContent).toContain(
    "Check your email to verify your account.",
  );
  const registration = fetchReply.mock.calls
    .map(([request]) => request)
    .find(
      (input) => input instanceof Request && input.url.endsWith("/register"),
    );
  if (!(registration instanceof Request))
    throw new Error("Registration did not reach the API.");
  expect(await registration.json()).toEqual({
    email: address,
    password,
    policies,
    language: "en",
  });
  await act(async () => button("Sign in").click());
  await fillAndSubmit({ email: address, password });
  expect(document.body.textContent).toContain(
    "Verify your email to access the dashboard.",
  );
  expect(events).toBeUndefined();
  await act(async () => button("Resend verification").click());
  await fillAndSubmit({ email: address });
  expect(document.body.textContent).toContain("If this address is eligible");
});

it("removes the verification secret from the URL and reconciles an expired verified session", async () => {
  current.localStorage.setItem("codomain-language", "tr");
  profileLanguage = "tr";
  loggedIn = session;
  await mount(`#action=verify-email&token=${token}`);
  expect(window.location.hash).toBe("");
  expect(element("main").getAttribute("lang")).toBe("tr");
  await fillAndSubmit();
  expect(document.body.textContent).toContain("E-posta doğrulandı.");
  expect(document.body.textContent).toContain(
    "Kontrol paneli erişiminiz açık.",
  );
  loggedIn = undefined;
  expect(events).toBeDefined();
  await act(async () => {
    events?.dispatchEvent(new Event("error"));
  });
  expect(document.body.textContent).not.toContain(
    "Kontrol paneli erişiminiz açık.",
  );
});

it("submits a reset link once and requires sign-in after the password changes", async () => {
  await mount(`#action=reset-password&token=${token}`);
  await fillAndSubmit({ password });
  expect(document.body.textContent).toContain(
    "Password changed. Sign in again.",
  );
  await fillAndSubmit({ email: address, password });
  await act(async () => button("Sign out").click());
  const logout = fetchReply.mock.calls
    .map(([request]) => request)
    .find((input) => input instanceof Request && input.url.endsWith("/logout"));
  if (!(logout instanceof Request))
    throw new Error("Logout did not reach the API.");
  expect(logout.headers.get("x-csrf-token")).toBe(session.csrfToken);
  expect(document.body.textContent).not.toContain(
    "Verify your email to access the dashboard.",
  );
});

it("continues through a required code before opening the dashboard", async () => {
  requireOtp = true;
  await mount();
  await fillAndSubmit({ email: address, password, remember: true });
  expect(document.body.textContent).not.toContain(
    "Dashboard access is active.",
  );
  expect(document.body.textContent).toContain("Email sign-in code");
  await act(async () => button("Resend code").click());
  await fillAndSubmit({ code: "123456" });
  expect(document.body.textContent).toContain("Dashboard access is active.");
  const login = fetchReply.mock.calls
    .map(([request]) => request)
    .find((value) => value instanceof Request && value.url.endsWith("/login"));
  if (!(login instanceof Request))
    throw new Error("Expected password sign-in.");
  expect(await login.json()).toEqual({
    email: address,
    password,
    remember: true,
  });
});

it("only replaces a session selected by the customer and exposes owner-only settings after sign-in", async () => {
  atLimit = true;
  showSettings = true;
  await mount();
  await fillAndSubmit({ email: address, password });
  expect(document.body.textContent).toContain(
    "Choose a session to end before signing in",
  );
  expect(document.body.textContent).toContain("Fixture desktop");
  await act(async () => button("End session and sign in").click());
  expect(document.body.textContent).toContain("Dashboard access is active.");
  expect(document.body.textContent).toContain("New device signed in");
  await act(async () => button("End session").click());
  await act(async () => button("Require an email code at sign-in").click());
  expect(document.body.textContent).not.toContain(
    "Dashboard access is active.",
  );
});
