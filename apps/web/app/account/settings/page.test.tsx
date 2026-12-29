// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../../src/i18n/provider";
import SettingsPage from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/account/settings",
}));
const respond = vi.fn<typeof fetch>();
vi.mock("../../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../../src/api-client")>();
  return {
    createPanelApi: () => {
      const api = original.createPanelApi("http://localhost");
      api.use({ onRequest: ({ request }) => respond(request) });
      return api;
    },
  };
});

const csrfToken = "c".repeat(43);
let language: "en" | "tr";
let privacy: { deletionDueAt: string | null; reauthentication: string };

function reply(request: Request) {
  const path = new URL(request.url).pathname.replace("/api/v1/account/", "");
  switch (path) {
    case "session":
      return Response.json({ verified: true, csrfToken });
    case "profile":
      return Response.json({ email: "ada@example.test", language });
    case "privacy":
      return Response.json(privacy);
    case "privacy/exports":
    case "announcements":
      return Response.json([]);
    case "notifications":
      return Response.json({ unread: 0, notifications: [] });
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
    case "sessions":
      return Response.json({
        sessions: [
          {
            id: "a".repeat(64),
            expiresAt: 1_234_000,
            lastActivityAt: 1_000,
            device: "Fixture desktop",
            browser: "Fixture browser",
            ip: "192.0.2.1",
          },
        ],
        loginOtpEnabled: false,
        currentId: "b".repeat(64),
      });
    case "sign-in-activity":
      return Response.json({
        activity: [],
        alerts: [
          {
            id: "alert-1",
            kind: "new-device",
            recordedAt: "2026-12-01T10:00:00.000Z",
            ip: "192.0.2.9",
            device: "Fixture phone",
            browser: "Fixture browser",
          },
        ],
      });
    default:
      return Response.json([]);
  }
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/account/settings");
  language = "en";
  privacy = { deletionDueAt: null, reauthentication: "password" };
  respond.mockReset();
  respond.mockImplementation(async (request) => reply(request as Request));
});
afterEach(cleanup);

function mount() {
  render(
    <PanelIntlProvider>
      <SettingsPage />
    </PanelIntlProvider>,
  );
}

it("has one heading and a profile with appearance and sign out", async () => {
  mount();
  await screen.findByDisplayValue("ada@example.test");
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(
    screen.getByRole("navigation", { name: "Settings sections" }),
  ).toBeTruthy();
  const choices = screen.getByRole("group", { name: "Appearance" });
  expect(choices.querySelectorAll("button")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() =>
    expect(
      respond.mock.calls.some(([request]) =>
        (request as Request).url.endsWith("/account/logout"),
      ),
    ).toBe(true),
  );
});

it("uses the verified profile language and saves changes with CSRF", async () => {
  language = "tr";
  respond.mockImplementation(async (request) => {
    const req = request as Request;
    if (req.url.endsWith("/profile") && req.method === "POST") {
      expect(req.headers.get("X-CSRF-Token")).toBe(csrfToken);
      language = ((await req.json()) as { language: "en" | "tr" }).language;
    }
    return reply(req);
  });
  mount();
  const select = await screen.findByRole("combobox", { name: "Profil dili" });
  fireEvent.change(select, { target: { value: "en" } });
  await screen.findByRole("combobox", { name: "Profile language" });
  expect(language).toBe("en");
  expect(window.localStorage.getItem("codomain-language")).toBe("en");
});

it("applies and remembers explicit appearance choices", async () => {
  window.localStorage.setItem("codomain-appearance", "dark");
  mount();
  await screen.findByDisplayValue("ada@example.test");
  const choice = (name: string) =>
    screen.getByRole("button", { name }) as HTMLButtonElement;
  expect(choice("Dark").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(choice("Light"));
  expect(document.documentElement.dataset.appearance).toBe("light");
  expect(window.localStorage.getItem("codomain-appearance")).toBe("light");
  expect(choice("Light").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(choice("System"));
  expect(document.documentElement.dataset.appearance).toBeUndefined();
});

it("locks required notification channels and saves optional channels", async () => {
  respond.mockImplementation(async (request) => {
    const req = request as Request;
    if (
      req.url.endsWith("/notification-preferences") &&
      req.method === "POST"
    ) {
      expect(req.headers.get("X-CSRF-Token")).toBe(csrfToken);
      const change = await req.json();
      expect(change).toEqual({
        type: "quota-warning",
        channel: "email",
        enabled: false,
      });
      return Response.json([{ ...change, required: false }]);
    }
    return reply(req);
  });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Notifications" }));
  const optional = await screen.findByRole<HTMLInputElement>("checkbox", {
    name: /Quota running low.*Email/,
  });
  const required = screen.getByRole<HTMLInputElement>("checkbox", {
    name: /Quota used up.*Dashboard.*Required/,
  });
  expect(required.disabled).toBe(true);
  expect(required.checked).toBe(true);
  expect(optional.checked).toBe(true);
  fireEvent.click(optional);
  await waitFor(() => expect(optional.checked).toBe(false));
});

it("shows security alerts and ends a session the customer selects", async () => {
  respond.mockImplementation(async (request) => {
    const req = request as Request;
    if (req.url.endsWith("/sessions/revoke")) {
      expect(req.headers.get("X-CSRF-Token")).toBe(csrfToken);
      expect(await req.json()).toEqual({ id: "a".repeat(64) });
      return Response.json({ accepted: true });
    }
    return reply(req);
  });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Security" }));
  await screen.findByText("New device signed in");
  expect(
    screen.getByRole("checkbox", { name: /email code at every sign-in/ }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "End session" }));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "End session" })).toBeNull(),
  );
});

it("requests an export using email verification and displays the owner download deadline", async () => {
  window.history.replaceState(null, "", "/account/settings#data");
  const id = crypto.randomUUID();
  const requestedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 86_400_000).toISOString();
  let ready = false;
  let limited = true;
  respond.mockImplementation(async (request) => {
    const req = request as Request;
    const path = new URL(req.url).pathname;
    if (!path.includes("/privacy/exports")) return reply(req);
    if (req.method === "GET")
      return Response.json(
        ready ? [{ id, requestedAt, expiresAt, status: "ready" }] : [],
      );
    expect(req.headers.get("X-CSRF-Token")).toBe(csrfToken);
    if (path.endsWith("/begin")) {
      expect(await req.json()).toEqual({});
      if (limited) {
        limited = false;
        return Response.json({}, { status: 429 });
      }
      return Response.json({ id, expiresAt });
    }
    expect(await req.json()).toEqual({ id, code: "123456" });
    ready = true;
    return Response.json({
      id,
      requestedAt,
      expiresAt: null,
      status: "queued",
    });
  });
  mount();
  const request = await screen.findByRole("button", {
    name: "Prepare the file",
  });
  fireEvent.click(request);
  await screen.findByText(/recently/);
  fireEvent.click(request);
  await screen.findByText("Check your email for the export code.");
  fireEvent.change(screen.getByLabelText("Email verification code"), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirm and prepare" }));
  const link = await screen.findByRole("link", { name: "Download ZIP" });
  expect(link.getAttribute("href")).toBe(
    `/api/v1/account/privacy/exports/${id}/download`,
  );
  expect(document.querySelector(`time[datetime="${expiresAt}"]`)).toBeTruthy();
});

it("schedules and cancels owner deletion through email verification and hides writes while pending", async () => {
  window.history.replaceState(null, "", "/account/settings#data");
  const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 300_000).toISOString();
  respond.mockImplementation(async (request) => {
    const req = request as Request;
    const path = new URL(req.url).pathname;
    if (!path.includes("/privacy/deletion/")) return reply(req);
    expect(req.headers.get("X-CSRF-Token")).toBe(csrfToken);
    const body = await req.json();
    if (path.endsWith("/begin")) {
      if (body.purpose === "schedule-deletion")
        expect(body).toEqual({
          purpose: "schedule-deletion",
          password: "Fixture123!",
        });
      else expect(body).toEqual({ purpose: "cancel-deletion" });
      return Response.json({ id, expiresAt });
    }
    expect(body).toMatchObject({ id, code: "123456" });
    privacy = {
      deletionDueAt: body.purpose === "schedule-deletion" ? due : null,
      reauthentication: "password",
    };
    return Response.json(privacy);
  });
  mount();
  fireEvent.change(await screen.findByLabelText("Current password"), {
    target: { value: "Fixture123!" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
  await screen.findByText("Check your email to confirm this action.");
  fireEvent.change(screen.getByLabelText("Email verification code"), {
    target: { value: "123456" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Confirm account deletion" }),
  );
  await screen.findByText(/Deletion is pending/);
  expect(document.querySelector(`time[datetime="${due}"]`)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Security" }));
  await screen.findByText(/read-only right now/);
  expect(screen.queryByText("Active sessions")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "My data" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Cancel the deletion" }),
  );
  await screen.findByText("Check your email to confirm this action.");
  fireEvent.change(screen.getByLabelText("Email verification code"), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
  await waitFor(() =>
    expect(document.querySelector("time[datetime]")).toBeNull(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Security" }));
  await screen.findByText("Active sessions");
});
