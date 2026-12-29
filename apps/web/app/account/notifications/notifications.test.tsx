// @vitest-environment happy-dom
import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../../src/i18n/provider";
import { CustomerActivity } from "../customer-activity";
import { CustomerAnnouncements } from "../customer-announcements";
import { CustomerNotifications } from "../customer-notifications";

vi.mock("next/navigation", () => ({ usePathname: () => "/account" }));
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
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);
const intl = (node: React.ReactNode) =>
  render(<PanelIntlProvider>{node}</PanelIntlProvider>);

// Copied from account/page.test.tsx and adapted to the rebuilt components.
it("displays announcement placements and keeps read and dismiss actions separate", async () => {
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
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request.");
    if (request.method === "GET") return Response.json([entry]);
    expect(request.headers.get("X-CSRF-Token")).toBe(csrfToken);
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
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
  intl(
    <CustomerAnnouncements
      csrfToken={csrfToken}
      refresh={0}
      readOnly={false}
    />,
  );
  await waitFor(() =>
    expect(document.querySelector("dialog[open]")?.textContent).toContain(
      entry.title,
    ),
  );
  expect(document.querySelector('aside[role="status"]')?.textContent).toContain(
    entry.title,
  );
  const banner = screen.getByLabelText("Announcement banner");
  await act(async () => {
    fireEvent.click(within(banner).getByRole("button", { name: "Dismiss" }));
  });
  expect(screen.queryByLabelText("Announcement banner")).toBeNull();
  await act(async () => {
    fireEvent.click(document.querySelector("dialog button")!);
  });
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

// Copied from account/page.test.tsx and adapted to the rebuilt components.
it("shows unread notifications, reads and deletes them, and warns about a new one", async () => {
  const events = new EventTarget();
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener = events.addEventListener.bind(events);
      close = vi.fn();
    },
  );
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
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request.");
    if (request.method === "POST") {
      const command = await request.json();
      expect(request.headers.get("X-CSRF-Token")).toBe(csrfToken);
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
  function Live() {
    const [refresh, setRefresh] = React.useState(0);
    React.useEffect(() => {
      const bump = () => setRefresh((value) => value + 1);
      events.addEventListener("notifications.changed", bump);
      return () => events.removeEventListener("notifications.changed", bump);
    }, []);
    return <CustomerNotifications csrfToken={csrfToken} refresh={refresh} />;
  }
  intl(<Live />);
  await screen.findByText("Traffic quota: 100% of your account pool is used.");
  expect(screen.getByText("1 unread")).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
  });
  await screen.findByText("Everything is read.");
  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Delete notification" }),
    );
  });
  await screen.findByText("No notifications.");
  entry.id = crypto.randomUUID();
  entry.readAt = null;
  deleted = false;
  await act(async () =>
    events.dispatchEvent(new Event("notifications.changed")),
  );
  await screen.findByText("New notification");
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  });
  expect(screen.queryByText("New notification")).toBeNull();
});

it("keeps notifications read-only and names the site in activity", async () => {
  const occurredAt = "2026-12-16T00:00:00.000Z";
  const siteId = crypto.randomUUID();
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request.");
    if (request.url.endsWith("/account/activity"))
      return Response.json([
        {
          id: crypto.randomUUID(),
          siteId,
          channel: "mcp",
          action: "site.created",
          occurredAt,
        },
      ]);
    if (request.url.endsWith("/sites/lifecycle"))
      return Response.json([{ id: siteId, name: "Atlas", state: "online" }]);
    return Response.json({
      unread: 1,
      notifications: [
        {
          id: crypto.randomUUID(),
          supportStarted: true,
          occurredAt,
          readAt: null,
        },
      ],
    });
  });
  const view = intl(
    <>
      <CustomerNotifications csrfToken={csrfToken} refresh={0} readOnly />
      <CustomerActivity refresh={0} />
    </>,
  );
  await screen.findByText(/started a read-only support session/);
  expect(view.container.querySelectorAll("button")).toHaveLength(0);
  await screen.findByText("Site created · Atlas");
  expect(document.body.textContent).toContain("Assistant ·");
  expect(document.body.textContent).not.toContain(siteId);
});

it("explains a failed inbox and an empty activity list", async () => {
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request.");
    return request.url.endsWith("/account/activity")
      ? Response.json([])
      : new Response(null, { status: 503 });
  });
  intl(
    <>
      <CustomerNotifications csrfToken={csrfToken} refresh={0} />
      <CustomerActivity refresh={0} />
    </>,
  );
  await screen.findByText("Notifications could not be loaded.");
  await screen.findByText("No activity yet.");
});

it("names the site in a site quota notice and never shows its id", async () => {
  const siteId = crypto.randomUUID();
  const quota = (id: string) => ({
    id: crypto.randomUUID(),
    quota: {
      resource: "traffic",
      scope: "site",
      siteId: id,
      threshold: 80,
      usedBytes: "80",
      limitBytes: "100",
    },
    occurredAt: "2026-12-16T00:00:00.000Z",
    readAt: null,
  });
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request.");
    if (request.url.endsWith("/sites/lifecycle"))
      return Response.json([{ id: siteId, name: "Atlas", state: "online" }]);
    return Response.json({
      unread: 2,
      notifications: [quota(siteId), quota(crypto.randomUUID())],
    });
  });
  intl(<CustomerNotifications csrfToken={csrfToken} refresh={0} />);
  await screen.findByText("Traffic quota: 80% used on Atlas.");
  expect(
    screen.getByText("Traffic quota: 80% used on one of your sites."),
  ).toBeTruthy();
  expect(document.body.textContent).not.toContain(siteId);
});
