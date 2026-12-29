import { Window } from "happy-dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "../../src/components/ui/toast";
import { PanelIntlProvider } from "../../src/i18n/provider";
import { RestartGuideButton } from "./customer-onboarding";
import AccountPage from "./page";
import type { OnboardingProgress } from "@codomain/contracts/account";

vi.mock("next/navigation", () => ({
  usePathname: () => "/account",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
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

/** Browsers submit a form with its first submit button when Enter is pressed. */
async function pressEnter(fields: Record<string, string | boolean>) {
  await act(async () => {
    for (const [name, value] of Object.entries(fields)) {
      const input = element<HTMLInputElement>(`input[name=${name}]`);
      if (typeof value === "boolean") input.click();
      else input.value = value;
    }
    element<HTMLFormElement>("form").requestSubmit(
      element<HTMLButtonElement>("form [type=submit]"),
    );
  });
}

const postedPaths = () =>
  fetchReply.mock.calls
    .map(([request]) => request as Request)
    .filter((request) => request.method === "POST")
    .map((request) => new URL(request.url).pathname);

/** The overview loads its parts on its own time, so wait for the text. */
async function expectInMain(text: string) {
  for (let i = 0; i < 50; i += 1) {
    if (element("main").textContent?.includes(text)) break;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
  expect(element("main").textContent).toContain(text);
}

async function mount(hash = "") {
  current.happyDOM.setURL(`http://localhost/account${hash}`);
  root = createRoot(element("div"));
  await act(async () =>
    root.render(
      <PanelIntlProvider>
        <ToastProvider>
          <AccountPage />
        </ToastProvider>
      </PanelIntlProvider>,
    ),
  );
}

it("shows owned site and job status in Turkish after verified sign-in", async () => {
  loggedIn = { ...session, verified: true };
  profileLanguage = "tr";
  await mount("?language=tr");
  const main = element("main");
  expect(main.textContent).toContain("Merhaba");
  expect(main.textContent).toContain("Asistanlar ve kullanım");
  await expectInMain("1 bekleyen veya çalışan, 1 başarısız");
  expect(window.localStorage.getItem("codomain-language")).toBe("tr");
});
it("keeps the overview visible if the job report fails", async () => {
  loggedIn = { ...session, verified: true };
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.url.endsWith("/mcp-operations")) throw new Error("offline");
    return reply(request);
  });
  await mount();
  await expectInMain("Job status is temporarily unavailable.");
  await expectInMain("Your sites");
});
it("refreshes the overview from the authenticated jobs event", async () => {
  loggedIn = { ...session, verified: true };
  await mount();
  await expectInMain("1 pending or running");
  jobStatus = "completed";
  await act(async () => events?.dispatchEvent(new Event("jobs.changed")));
  await expectInMain("0 pending or running");
});
it("stays signed in through an outage and asks to sign in once the session ended", async () => {
  loggedIn = { ...session, verified: true };
  await mount();
  await expectInMain("Your sites");
  for (const outage of [
    async () => Response.json({}, { status: 503 }),
    async () => Promise.reject(new Error("offline")),
  ]) {
    fetchReply.mockImplementation(async (input) => {
      const request = input as Request;
      return request.url.endsWith("/account/session")
        ? outage()
        : reply(request);
    });
    await act(async () => events?.dispatchEvent(new Event("error")));
    expect(document.querySelector("input[name=password]")).toBeNull();
    await expectInMain("Your sites");
  }
  fetchReply.mockImplementation(async (input) => reply(input as Request));
  loggedIn = undefined;
  await act(async () => events?.dispatchEvent(new Event("error")));
  expect(document.querySelector("input[name=password]")).toBeTruthy();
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
  await act(async () => button("Skip for now").click());
  expect(onboarding).toEqual({ step: "connection", status: "skipped" });
  expect(document.querySelector("h1")?.textContent).not.toContain(
    "Where should",
  );
  expect(document.body.textContent).toContain("The guide is paused.");
  await act(async () => root.unmount());
  root = createRoot(element("div"));
  await act(async () =>
    root.render(
      <PanelIntlProvider>
        <RestartGuideButton csrfToken={session.csrfToken} />
      </PanelIntlProvider>,
    ),
  );
  await act(async () => button("Open the starter guide").click());
  expect(onboarding).toEqual({ step: "intro", status: "active" });
  expect(document.body.textContent).toContain("Open the guide");
  await act(async () => root.unmount());
  await mount();
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  expect(document.querySelector("nav")).toBeNull();
  expect(document.querySelector("header")?.textContent).toContain(
    "Skip for now",
  );
  for (let i = 0; i < 5; i++) await act(async () => button("Continue").click());
  await act(async () => button("Finish guide").click());
  expect(onboarding).toEqual({ step: "publish", status: "complete" });
  expect(document.body.textContent).toContain("You’ve completed the guide.");
  await act(async () => root.unmount());
  await mount();
  expect(document.body.textContent).not.toContain(
    "You’ve completed the guide.",
  );
});

beforeEach(() => {
  onboarding = { step: "intro", status: "skipped" };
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
        const shared = (events ??= new EventTarget());
        shared.addEventListener("error", () =>
          this.dispatchEvent(new Event("error")),
        );
        shared.addEventListener("jobs.changed", () =>
          this.dispatchEvent(new Event("jobs.changed")),
        );
        shared.addEventListener("notifications.changed", () =>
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

it("opens the registration form from the landing link", async () => {
  await mount("?language=en&mode=register");
  expect(element("h1").textContent).toBe("Open your free account");
  expect(element<HTMLInputElement>("input[name=terms]").checked).toBe(false);
});

it("shows a suspended account its notice and hides the guide", async () => {
  loggedIn = { ...session, verified: true };
  fetchReply.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.url.endsWith("/account/privacy"))
      return Response.json({
        deletionDueAt: null,
        suspended: true,
        reauthentication: "password",
      });
    return reply(request);
  });
  await mount();
  expect(document.body.textContent).toContain("Your account is suspended.");
  expect(document.body.textContent).not.toContain("Get your first site online");
});

it("registers with current policy versions and switches to the unverified session flow", async () => {
  await mount();
  await act(async () => button("Sign up for free").click());
  await fillAndSubmit({ email: address, password, terms: true, privacy: true });
  expect(document.body.textContent).toContain("Check your email");
  expect(document.body.textContent).toContain(address);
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
  await act(async () => button("I clicked the link, continue").click());
  await fillAndSubmit({ email: address, password });
  expect(document.body.textContent).toContain(
    "Verify your email to access the dashboard.",
  );
  expect(events).toBeUndefined();
  await act(async () => button("Send again").click());
  await fillAndSubmit({ email: address });
  expect(document.body.textContent).toContain("If this address is eligible");
});

it("uses the email and password when Enter is pressed", async () => {
  await mount();
  await act(async () => button("Sign up for free").click());
  await pressEnter({ email: address, password, terms: true, privacy: true });
  expect(postedPaths()).toEqual(["/api/v1/account/register"]);
  fetchReply.mockClear();
  await act(async () => button("I clicked the link, continue").click());
  await pressEnter({ email: address, password });
  expect(postedPaths()).toEqual(["/api/v1/account/login"]);
});

it("starts Google only from its own button and after both approvals", async () => {
  await mount();
  await act(async () => button("Sign in with Google").click());
  expect(postedPaths()).toEqual(["/api/v1/account/google/start"]);
  fetchReply.mockClear();
  await act(async () => button("Sign up for free").click());
  const askedForEmail = vi.fn();
  element("input[name=email]").addEventListener("invalid", askedForEmail);
  await act(async () => button("Sign up with Google").click());
  expect(postedPaths()).toEqual([]);
  expect(askedForEmail).not.toHaveBeenCalled();
  expect(element("form [role=alert]").textContent).toBeTruthy();
  await act(async () => {
    element<HTMLInputElement>("input[name=terms]").click();
    element<HTMLInputElement>("input[name=privacy]").click();
  });
  await act(async () => button("Sign up with Google").click());
  expect(postedPaths()).toEqual(["/api/v1/account/google/start"]);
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
  expect(document.querySelector("nav")).not.toBeNull();
  loggedIn = undefined;
  expect(events).toBeDefined();
  await act(async () => {
    events?.dispatchEvent(new Event("error"));
  });
  expect(document.querySelector("nav")).toBeNull();
});

it("submits a reset link once and requires sign-in after the password changes", async () => {
  await mount(`#action=reset-password&token=${token}`);
  await fillAndSubmit({ password });
  expect(document.body.textContent).toContain(
    "Password changed. Sign in again.",
  );
  await fillAndSubmit({ email: address, password });
  await act(async () => button("Use another account").click());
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
  expect(document.querySelector("nav")).toBeNull();
  expect(document.body.textContent).toContain("Email sign-in code");
  await act(async () => button("Resend code").click());
  await fillAndSubmit({ code: "123456" });
  expect(document.querySelector("nav")).not.toBeNull();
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

it("only replaces a session selected by the customer", async () => {
  atLimit = true;
  await mount();
  await fillAndSubmit({ email: address, password });
  expect(document.body.textContent).toContain(
    "Choose a session to end before signing in",
  );
  expect(document.body.textContent).toContain("Fixture desktop");
  await act(async () => button("End session and sign in").click());
  expect(element("nav")).toBeDefined();
  const replace = fetchReply.mock.calls
    .map(([request]) => request)
    .find(
      (input) =>
        input instanceof Request && input.url.endsWith("/sessions/replace"),
    );
  if (!(replace instanceof Request))
    throw new Error("Expected the selected session to be replaced.");
  expect(await replace.json()).toEqual({ id: ownedSession.id });
});
