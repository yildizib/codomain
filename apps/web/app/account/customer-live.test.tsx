// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../src/i18n/provider";
import AssistantsLayout from "./assistants/layout";
import AssistantsPage from "./assistants/page";
import NotificationsPage from "./notifications/page";
import SettingsPage from "./settings/page";

vi.mock("next/navigation", () => ({ usePathname: () => "/account" }));
const respond = vi.fn<typeof fetch>();
vi.mock("../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/api-client")>();
  return {
    createPanelApi: () => {
      const api = original.createPanelApi("http://localhost");
      api.use({ onRequest: ({ request }) => respond(request) });
      return api;
    },
  };
});

const csrfToken = "c".repeat(43);
const announcement = {
  id: crypto.randomUUID(),
  version: 1,
  severity: "warning",
  title: "Planned service update",
  body: "Some requests may be delayed.",
  placements: ["notification", "banner", "modal", "toast"],
  dismissible: { banner: true, modal: false },
  endsAt: new Date(Date.now() + 600_000).toISOString(),
  readAt: null,
  dismissedPlacements: [],
  resurfaced: 0,
};
let inbox: {
  id: string;
  occurredAt: string;
  readAt: null;
  supportStarted: true;
}[];
let requests: string[];
let session: string;
let listeners: Map<string, () => void>;
let privacy: { deletionDueAt: string | null; reauthentication: string };

class FakeEventSource {
  addEventListener(name: string, listener: () => void) {
    listeners.set(name, listener);
  }
  close() {}
}

beforeEach(() => {
  window.localStorage.clear();
  requests = [];
  session = csrfToken;
  listeners = new Map();
  inbox = [];
  privacy = { deletionDueAt: null, reauthentication: "password" };
  Object.defineProperty(window, "EventSource", {
    value: FakeEventSource,
    configurable: true,
  });
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
  respond.mockReset();
  respond.mockImplementation(async (request) => {
    const req = request as Request;
    const path = new URL(req.url).pathname.replace("/api/v1/", "");
    if (req.method === "GET") requests.push(path);
    switch (path) {
      case "account/session":
        return Response.json({ verified: true, csrfToken: session });
      case "account/announcements":
        return Response.json([announcement]);
      case "account/notifications":
        return Response.json({ unread: inbox.length, notifications: inbox });
      case "account/privacy":
        return Response.json(privacy);
      case "account/profile":
        return Response.json({ email: "ada@example.test", language: "en" });
      default:
        return Response.json([]);
    }
  });
});
afterEach(cleanup);

const mount = (page: React.ReactNode) =>
  render(<PanelIntlProvider>{page}</PanelIntlProvider>);

async function expectPlacements() {
  expect(
    await screen.findByRole("complementary", { name: "Announcement banner" }),
  ).toBeTruthy();
  expect(screen.getByRole("status", { name: "New announcement" })).toBeTruthy();
  expect(
    await screen.findByRole("dialog", { name: announcement.title }),
  ).toBeTruthy();
}

it("shows banner, toast and modal on the assistants page", async () => {
  mount(
    <AssistantsLayout>
      <AssistantsPage />
    </AssistantsLayout>,
  );
  await expectPlacements();
});

it("shows banner, toast and modal on the settings page", async () => {
  mount(<SettingsPage />);
  await expectPlacements();
});

it("keeps the list on the notifications page and loads each source once", async () => {
  mount(<NotificationsPage />);
  await expectPlacements();
  expect(
    await screen.findByRole("heading", { name: "Announcements" }),
  ).toBeTruthy();
  await waitFor(() =>
    expect(
      requests.filter((path) => path === "account/notifications"),
    ).toHaveLength(1),
  );
  expect(
    requests.filter((path) => path === "account/announcements"),
  ).toHaveLength(1);
  expect(requests.filter((path) => path === "account/privacy")).toHaveLength(1);
});

it("tells about a new notification on any page", async () => {
  mount(<SettingsPage />);
  await screen.findByDisplayValue("ada@example.test");
  await waitFor(() => expect(requests).toContain("account/notifications"));
  inbox = [
    {
      id: crypto.randomUUID(),
      occurredAt: new Date().toISOString(),
      readAt: null,
      supportStarted: true,
    },
  ];
  await act(async () => listeners.get("notifications.changed")?.());
  expect(await screen.findByText("New notification")).toBeTruthy();
});

it("keeps the unread badge in step with the inbox", async () => {
  mount(<SettingsPage />);
  await screen.findByDisplayValue("ada@example.test");
  expect(screen.queryByText("1 unread notification")).toBeNull();
  inbox = [
    {
      id: crypto.randomUUID(),
      occurredAt: new Date().toISOString(),
      readAt: null,
      supportStarted: true,
    },
  ];
  await act(async () => listeners.get("notifications.changed")?.());
  expect(
    (await screen.findAllByText("1 unread notification")).length,
  ).toBeGreaterThan(0);
  inbox = [];
  await act(async () => listeners.get("notifications.changed")?.());
  await waitFor(() =>
    expect(screen.queryByText("1 unread notification")).toBeNull(),
  );
});

it("starts the page again when another customer signed in", async () => {
  mount(<SettingsPage />);
  const email = await screen.findByDisplayValue("ada@example.test");
  await act(async () => listeners.get("refresh")?.());
  expect(email.isConnected).toBe(true);
  session = "d".repeat(43);
  await act(async () => listeners.get("refresh")?.());
  await screen.findByDisplayValue("ada@example.test");
  expect(email.isConnected).toBe(false);
});
