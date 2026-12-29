// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../src/i18n/provider";
import { CustomerOverview } from "./customer-overview";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/account",
}));

const replies = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../../src/api-client", () => ({
  createPanelApi: () => ({
    GET: async (path: string) => {
      const data = replies.get(path);
      return { data, response: { status: data === undefined ? 500 : 200 } };
    },
    POST: async () => ({ data: undefined, response: { status: 500 } }),
  }),
}));

const atlas = "11111111-1111-4111-8111-111111111111";
const site = (over: Record<string, unknown>) => ({
  id: atlas,
  name: "Atlas Architecture",
  state: "online",
  label: "atlas",
  hostname: "atlas.example.test",
  trashExpiresAt: null,
  liveVersion: 4,
  previewVersion: 5,
  traffic: null,
  ...over,
});
const now = Date.now();
const minutesAgo = (minutes: number) =>
  new Date(now - minutes * 60_000).toISOString();

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("codomain-language", "en");
  replies.clear();
  replies.set("/api/v1/sites/lifecycle", [site({})]);
  replies.set("/api/v1/account/activity", [
    {
      id: "a1",
      action: "site.published",
      channel: "panel",
      occurredAt: minutesAgo(2),
      siteId: atlas,
    },
    {
      id: "a2",
      action: "something.new",
      channel: "mcp",
      occurredAt: minutesAgo(3000),
      siteId: "99999999-9999-4999-8999-999999999999",
    },
  ]);
  replies.set("/api/v1/account/mcp-operations", [
    { status: "pending" },
    { status: "running" },
    { status: "failed" },
  ]);
  replies.set("/api/v1/account/usage", {
    totals: { confirmedBytes: "2500000" },
    trafficNotices: [{}, {}],
  });
});
afterEach(cleanup);

const open = () =>
  render(
    <PanelIntlProvider>
      <CustomerOverview language="en" refresh={0} />
    </PanelIntlProvider>,
  );

it("greets without a name and points to the version that is ready", async () => {
  open();
  expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe(
    "Hello",
  );
  const next = await screen.findByRole("heading", {
    name: "Atlas Architecture V5 is ready to publish",
  });
  expect(next).toBeDefined();
  expect(
    screen.getByRole("link", { name: "Review V5" }).getAttribute("href"),
  ).toBe(`/sites/manage?site=${atlas}`);
});

it("lists sites and recent activity with site names, never IDs", async () => {
  open();
  const sites = await screen.findByRole("list", { name: "Your sites" });
  expect(sites.textContent).toContain("V4 live");
  expect(sites.textContent).toContain("V5 in preview");
  const recent = await screen.findByRole("list", { name: "Recent activity" });
  const [published, other] = within(recent).getAllByRole("listitem");
  expect(published?.textContent).toContain("Atlas Architecture was published");
  expect(published?.textContent).toMatch(/2 min/);
  expect(other?.textContent).toContain("Something changed on your site");
  expect(recent.textContent).not.toContain("9999");
  expect(screen.getByRole("link", { name: "All" }).getAttribute("href")).toBe(
    "/account/notifications",
  );
});

it("keeps the assistant job and usage summaries with links", async () => {
  open();
  expect(
    await screen.findByText("2 pending or running, 1 failed recently"),
  ).toBeDefined();
  expect(
    await screen.findByText("2.5 MB confirmed, 2 traffic notices this month"),
  ).toBeDefined();
  expect(
    screen
      .getByRole("link", { name: "View assistant activity" })
      .getAttribute("href"),
  ).toBe("/account/assistants");
  expect(
    screen
      .getByRole("link", { name: "View usage details" })
      .getAttribute("href"),
  ).toBe("/account/usage");
});

it("uses plain next steps when there is nothing to review", async () => {
  replies.set("/api/v1/sites/lifecycle", []);
  open();
  expect(await screen.findByText("Create your first site")).toBeDefined();
  expect(screen.getByText("You have no sites yet.")).toBeDefined();
  cleanup();
  replies.set("/api/v1/sites/lifecycle", [
    site({ liveVersion: null, previewVersion: null }),
  ]);
  open();
  expect(
    await screen.findByText("Atlas Architecture is waiting for content"),
  ).toBeDefined();
  expect(document.body.textContent).not.toMatch(/null|V0/);
  cleanup();
  replies.set("/api/v1/sites/lifecycle", [site({ previewVersion: null })]);
  open();
  expect(await screen.findByText("Everything is up to date")).toBeDefined();
});

it("says each part is unavailable when its request fails", async () => {
  replies.delete("/api/v1/sites/lifecycle");
  replies.delete("/api/v1/account/activity");
  replies.delete("/api/v1/account/mcp-operations");
  replies.delete("/api/v1/account/usage");
  open();
  expect(
    await screen.findByText("Site status is temporarily unavailable."),
  ).toBeDefined();
  expect(
    screen.getByText("Activity is temporarily unavailable."),
  ).toBeDefined();
  expect(
    screen.getByText("Job status is temporarily unavailable."),
  ).toBeDefined();
  expect(screen.getByText("Usage is temporarily unavailable.")).toBeDefined();
});
