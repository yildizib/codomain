// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../src/i18n/provider";
import { AuditLog } from "./audit-log";
import { CustomerPage } from "./customer-page";
import { CustomerList } from "./customers";
import { Maintenance } from "./maintenance";
import { SupportGate } from "./support";
import { TopUpDialog, type PendingTopUps } from "./traffic-top-up";

const reply = vi.fn<typeof fetch>();
vi.mock("../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/api-client")>();
  return {
    createPanelApi: () => {
      const client = original.createPanelApi("http://localhost");
      client.use({ onRequest: ({ request }) => reply(request) });
      return client;
    },
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/customers",
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({}),
}));

const accountId = crypto.randomUUID();
const siteId = crypto.randomUUID();
const summary = {
  id: accountId,
  email: "owner@example.test",
  createdAt: "2026-01-05T10:00:00.000Z",
  state: "active",
  siteCount: 1,
};
const gigabyte = 1e9;

beforeEach(() => {
  window.localStorage.setItem("codomain-language", "en");
  reply
    .mockReset()
    .mockImplementation(async () => Response.json({}, { status: 404 }));
});
afterEach(cleanup);

async function mount(element: ReactElement) {
  await act(async () => {
    render(<PanelIntlProvider>{element}</PanelIntlProvider>);
  });
}
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
const text = () => document.body.textContent ?? "";
const urls = () =>
  reply.mock.calls.map(([request]) => new URL((request as Request).url));

it("lists customers with search, state filter and paging, without typing an account ID", async () => {
  reply.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    return Response.json({
      customers: [summary],
      nextCursor: url.searchParams.get("cursor") ? null : "next_page",
    });
  });
  await mount(<CustomerList />);
  expect(text()).toContain("owner@example.test");
  const link = document.querySelector<HTMLAnchorElement>(
    "a[href^='/admin/customers/']",
  );
  expect(link?.getAttribute("href")).toBe(`/admin/customers/${accountId}`);
  expect(text()).not.toContain(accountId);
  const more = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "Show more",
  );
  await act(async () => more?.click());
  expect(urls().at(-1)?.searchParams.get("cursor")).toBe("next_page");
  expect(
    [...document.querySelectorAll("button")].some(
      (b) => b.textContent === "Show more",
    ),
  ).toBe(false);
  fireEvent.change(document.querySelector("input[name=search]")!, {
    target: { value: "owner" },
  });
  fireEvent.change(document.querySelector("select[name=state]")!, {
    target: { value: "suspended" },
  });
  await act(async () => {
    fireEvent.submit(document.querySelector("form")!);
  });
  const last = urls().at(-1);
  expect(last?.searchParams.get("search")).toBe("owner");
  expect(last?.searchParams.get("state")).toBe("suspended");
});

it("shows the empty and failed states of the customer list", async () => {
  reply.mockImplementation(async () =>
    Response.json({ customers: [], nextCursor: null }),
  );
  await mount(<CustomerList />);
  expect(text()).toContain("No customers yet.");
  cleanup();
  reply.mockImplementation(async () => Response.json({}, { status: 500 }));
  await mount(<CustomerList />);
  expect(document.querySelector("[role=alert]")?.textContent).toContain(
    "could not be loaded",
  );
});

const detail = {
  customer: summary,
  sites: [
    {
      id: siteId,
      name: "Owner site",
      hostname: "owner.example.test",
      state: "online",
      suspended: false,
      liveVersion: 3,
      trafficMonth: "2026-12",
      trafficUsedBytes: String(gigabyte),
      trafficLimitBytes: String(10 * gigabyte),
      trafficTopUpBytes: "0",
      trafficLimitSource: "default",
      storageCapBytes: null,
    },
  ],
  limits: [{ resource: "site-slots", value: 3, source: "default" }],
};

it("loads one customer with sites, limits and actions that start from the page", async () => {
  reply.mockImplementation(async (input) =>
    new URL((input as Request).url).pathname.endsWith("/support")
      ? Response.json({}, { status: 404 })
      : Response.json(detail),
  );
  await mount(
    <SupportGate>
      <CustomerPage accountId={accountId} />
    </SupportGate>,
  );
  expect(text()).toContain("owner@example.test");
  expect(text()).toContain("Owner site");
  expect(text()).toContain("1 GB / 10 GB");
  expect(text()).toContain("Add traffic");
  expect(text()).toContain("Start support");
  expect(text()).toContain("End all sessions");
  expect(text()).not.toContain(siteId);
  expect(urls()[1]?.pathname).toBe(`/api/v1/admin/customers/${accountId}`);
});

it("titles the suspension dialog with the customer email and offers a quiet cancel beside a danger confirm", async () => {
  reply.mockImplementation(async (input) =>
    new URL((input as Request).url).pathname.endsWith("/support")
      ? Response.json({}, { status: 404 })
      : Response.json(detail),
  );
  await mount(
    <SupportGate>
      <CustomerPage accountId={accountId} />
    </SupportGate>,
  );
  const open = [...document.querySelectorAll("button")].filter(
    (b) => b.textContent === "Suspend",
  );
  await act(async () => open.at(-1)?.click());
  const dialogElement = document.querySelector('[role="dialog"]');
  expect(dialogElement?.textContent).toContain("Suspend owner@example.test?");
  const labelled = [...dialogElement!.querySelectorAll("button")].map(
    (b) => b.textContent,
  );
  expect(labelled).toContain("Cancel");
  expect(labelled).toContain("Apply restriction");
  await act(async () => {
    [...dialogElement!.querySelectorAll("button")]
      .find((b) => b.textContent === "Cancel")
      ?.click();
  });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it("tells a missing customer from a failed load", async () => {
  reply.mockImplementation(async () => Response.json({}, { status: 404 }));
  await mount(
    <SupportGate>
      <CustomerPage accountId={accountId} />
    </SupportGate>,
  );
  expect(text()).toContain("This customer was not found.");
  cleanup();
  reply.mockImplementation(async (input) =>
    Response.json(
      {},
      {
        status: new URL((input as Request).url).pathname.endsWith("/support")
          ? 404
          : 500,
      },
    ),
  );
  await mount(
    <SupportGate>
      <CustomerPage accountId={accountId} />
    </SupportGate>,
  );
  expect(text()).toContain("This customer could not be loaded.");
});

const memory: { current: PendingTopUps } = { current: new Map() };
const dialog = (
  site = { id: siteId, name: "Owner site" },
  onApplied = vi.fn(),
) => (
  <TopUpDialog
    accountId={accountId}
    site={site}
    pending={memory.current}
    onClose={vi.fn()}
    onApplied={onApplied}
  />
);
async function topUp(onApplied = vi.fn()) {
  memory.current = new Map();
  await mount(dialog(undefined, onApplied));
  fireEvent.change(document.querySelector("input[name=gigabytes]")!, {
    target: { value: "2" },
  });
  fireEvent.change(document.querySelector("textarea[name=reason]")!, {
    target: { value: "Launch week" },
  });
  return onApplied;
}
const submitTopUp = () =>
  act(async () => {
    fireEvent.submit(document.querySelector("form")!);
  });
const bodies = async () =>
  Promise.all(
    reply.mock.calls.map(
      ([request]) =>
        (request as Request).clone().json() as Promise<{
          requestId: string;
          bytes: number;
        }>,
    ),
  );

it("reuses one request id after an unclear top-up result and renews it after success", async () => {
  reply
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        status: "applied",
        month: "2026-12",
        totalTopUpBytes: String(2 * gigabyte),
      }),
    );
  const onApplied = await topUp();
  await submitTopUp();
  expect(text()).toContain("The result is unclear");
  await submitTopUp();
  expect(text()).toContain("Traffic added. This month's extra: 2 GB.");
  expect(onApplied).toHaveBeenCalledTimes(1);
  const [first, second] = await bodies();
  expect(first?.requestId).toBe(second?.requestId);
  expect(first?.bytes).toBe(2 * gigabyte);
});

it("renews the request id after a definite refusal and rejects invalid amounts locally", async () => {
  reply
    .mockResolvedValueOnce(Response.json({}, { status: 422 }))
    .mockResolvedValueOnce(Response.json({}, { status: 422 }));
  await topUp();
  await submitTopUp();
  expect(text()).toContain("The top-up was refused.");
  await submitTopUp();
  const [first, second] = await bodies();
  expect(first?.requestId).not.toBe(second?.requestId);
  fireEvent.change(document.querySelector("input[name=gigabytes]")!, {
    target: { value: "5000" },
  });
  await submitTopUp();
  expect(reply).toHaveBeenCalledTimes(2);
  expect(text()).toContain("Enter an amount between");
});

it("translates audit actions and falls back to the raw code only when none exists", async () => {
  const entry = (action: string) => ({
    id: crypto.randomUUID(),
    occurredAt: "2026-12-20T09:00:00.000Z",
    actor: "admin@example.test",
    action,
    target: { scope: "account", accountId, siteId: null },
    outcome: "succeeded",
    reason: "Requested",
    previous: null,
    next: null,
  });
  reply.mockImplementation(async () =>
    Response.json({
      entries: [entry("login.email-otp"), entry("brand.new-action")],
      nextCursor: null,
    }),
  );
  await mount(<AuditLog />);
  expect(text()).not.toContain("login.email-otp");
  const codes = [...document.querySelectorAll("code")].map(
    (code) => code.textContent,
  );
  expect(codes).toEqual(["brand.new-action"]);
  fireEvent.change(document.querySelector("input[name=action]")!, {
    target: { value: "login.email-otp" },
  });
  await act(async () => {
    fireEvent.submit(document.querySelector("form")!);
  });
  expect(urls().at(-1)?.searchParams.get("action")).toBe("login.email-otp");
  await settle();
});

it("keeps the exact input after an unclear result and restores it when the dialog is reopened", async () => {
  reply
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        status: "replayed",
        month: "2026-12",
        totalTopUpBytes: String(2 * gigabyte),
      }),
    );
  await topUp();
  await submitTopUp();
  expect(text()).toContain("The result is unclear");
  expect(
    document.querySelector<HTMLInputElement>("input[name=gigabytes]")?.disabled,
  ).toBe(true);
  cleanup();
  await mount(dialog());
  expect(text()).toContain("The result is unclear");
  const hours = document.querySelector<HTMLInputElement>(
    "input[name=gigabytes]",
  )!;
  expect([hours.disabled, hours.value]).toEqual([true, "2"]);
  expect(
    document.querySelector<HTMLTextAreaElement>("textarea[name=reason]")?.value,
  ).toBe("Launch week");
  await submitTopUp();
  const [first, second] = await bodies();
  expect(second).toEqual(first);
  expect(text()).toContain("already applied");
});

it("never starts a new request id after an unclear result, even when a retry is refused with 4xx", async () => {
  reply
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({}, { status: 429 }))
    .mockResolvedValueOnce(
      Response.json({
        status: "applied",
        month: "2026-12",
        totalTopUpBytes: String(2 * gigabyte),
      }),
    );
  await topUp();
  for (let attempt = 0; attempt < 4; attempt += 1) await submitTopUp();
  const all = await bodies();
  expect(new Set(all.map((body) => JSON.stringify(body))).size).toBe(1);
  expect(memory.current.size).toBe(0);
});

it("offers a deliberate new start once the server refuses to settle an unclear top-up", async () => {
  reply
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({}, { status: 409 }))
    .mockResolvedValueOnce(Response.json({}, { status: 503 }));
  await topUp();
  const startOver = () =>
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Discard and start over",
    );
  await submitTopUp();
  expect(startOver()).toBeUndefined();
  await submitTopUp();
  expect(text()).toContain("may already have been added");
  cleanup();
  await mount(dialog());
  expect(text()).toContain("may already have been added");
  await act(async () => startOver()?.click());
  const amount = document.querySelector<HTMLInputElement>(
    "input[name=gigabytes]",
  )!;
  expect([amount.disabled, amount.value]).toEqual([false, ""]);
  expect(text()).not.toContain("may already have been added");
  fireEvent.change(amount, { target: { value: "1" } });
  fireEvent.change(document.querySelector("textarea[name=reason]")!, {
    target: { value: "Checked" },
  });
  await submitTopUp();
  const [first, second, third] = await bodies();
  expect(second).toEqual(first);
  expect(third?.requestId).not.toBe(first?.requestId);
  expect(third?.bytes).toBe(gigabyte);
});

it("names the month of a top-up that was applied earlier", async () => {
  reply.mockResolvedValueOnce(
    Response.json({
      status: "replayed",
      month: "2026-11",
      totalTopUpBytes: String(2 * gigabyte),
    }),
  );
  await topUp();
  await submitTopUp();
  expect(text()).toContain("Extra traffic for 2026-11: 2 GB.");
});

it("does not carry an unclear top-up over to another site", async () => {
  reply
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({}, { status: 503 }));
  await topUp();
  await submitTopUp();
  cleanup();
  await mount(dialog({ id: crypto.randomUUID(), name: "Other site" }));
  const field = document.querySelector<HTMLInputElement>(
    "input[name=gigabytes]",
  )!;
  expect([field.disabled, field.value]).toEqual([false, ""]);
  expect(text()).not.toContain("The result is unclear");
  fireEvent.change(field, { target: { value: "1" } });
  fireEvent.change(document.querySelector("textarea[name=reason]")!, {
    target: { value: "Other" },
  });
  await submitTopUp();
  const [first, second] = await bodies();
  expect(second?.requestId).not.toBe(first?.requestId);
});

it("uses decimal units for the amount and the display", async () => {
  reply.mockResolvedValueOnce(
    Response.json({
      status: "applied",
      month: "2026-12",
      totalTopUpBytes: "10000000000",
    }),
  );
  await topUp();
  await submitTopUp();
  expect((await bodies())[0]?.bytes).toBe(2_000_000_000);
  expect(text()).toContain("10 GB");
  expect(
    document.querySelector<HTMLInputElement>("input[name=gigabytes]")?.max,
  ).toBe("1099.511627776");
});

it("schedules one maintenance surface from its row and keeps both descriptions", async () => {
  reply.mockImplementation(async (input) => {
    expect(await (input as Request).clone().json()).toMatchObject({
      surface: "publishing",
      window: {
        description: { en: "Publishing paused", tr: "Yayınlama duraklatıldı" },
      },
    });
    return Response.json({ accepted: true });
  });
  await mount(<Maintenance />);
  const row = [...document.querySelectorAll("li")].find((item) =>
    item.textContent?.startsWith("Publishing"),
  );
  await act(async () => row?.querySelector("button")?.click());
  fireEvent.change(document.querySelector("input[name=end]")!, {
    target: { value: "2099-01-01T14:00" },
  });
  fireEvent.change(document.querySelector("textarea[name=en]")!, {
    target: { value: "Publishing paused" },
  });
  fireEvent.change(document.querySelector("textarea[name=tr]")!, {
    target: { value: "Yayınlama duraklatıldı" },
  });
  await act(async () => {
    fireEvent.submit(document.querySelector("form")!);
  });
  expect(reply).toHaveBeenCalledTimes(1);
  expect(text()).toContain("Maintenance settings saved.");
});

/** Answers the customer page; `customer` is read again on every load. */
function customerApi(customer: () => Response | Promise<Response>) {
  reply.mockImplementation(async (input) => {
    const path = new URL((input as Request).url).pathname;
    if (path.endsWith("/support")) return Response.json({}, { status: 404 });
    if (path.endsWith("/traffic-top-ups"))
      return Response.json({
        status: "applied",
        month: "2026-12",
        totalTopUpBytes: String(2 * gigabyte),
      });
    return customer();
  });
}
const mountCustomer = () =>
  mount(
    <SupportGate>
      <CustomerPage accountId={accountId} />
    </SupportGate>,
  );
const clickButton = (label: string) =>
  act(async () => {
    [...document.querySelectorAll("button")]
      .find((candidate) => candidate.textContent === label)!
      .click();
  });
async function addTraffic() {
  await clickButton("Add traffic");
  fireEvent.change(document.querySelector("input[name=gigabytes]")!, {
    target: { value: "2" },
  });
  fireEvent.change(document.querySelector("textarea[name=reason]")!, {
    target: { value: "Launch week" },
  });
  await submitTopUp();
}

it("keeps the top-up confirmation open while the customer page refreshes", async () => {
  let loads = 0;
  let answerRefresh!: (response: Response) => void;
  customerApi(() =>
    ++loads === 1
      ? Response.json(detail)
      : new Promise((resolve) => (answerRefresh = resolve)),
  );
  await mountCustomer();
  await addTraffic();
  const confirmed = () => {
    const shown = document.querySelector("[role=dialog]");
    expect(shown?.textContent).toContain(
      "Traffic added. This month's extra: 2 GB.",
    );
    expect(shown?.querySelector("button[type=submit]")).toBeNull();
  };
  await settle();
  expect(loads).toBe(2);
  confirmed();
  await act(async () => answerRefresh(Response.json(detail)));
  await settle();
  confirmed();
});

it("keeps the confirmation and says so when the refresh fails", async () => {
  let loads = 0;
  customerApi(() =>
    ++loads === 1 ? Response.json(detail) : Response.json({}, { status: 503 }),
  );
  await mountCustomer();
  await addTraffic();
  expect(document.querySelector("[role=dialog]")?.textContent).toContain(
    "Traffic added.",
  );
  expect(text()).toContain("owner@example.test");
  expect(document.querySelectorAll("[role=alert]").length).toBeGreaterThan(0);
});

it("reads the customer again after the suspension dialog closes", async () => {
  let state = "active";
  customerApi(() =>
    Response.json({ ...detail, customer: { ...detail.customer, state } }),
  );
  await mountCustomer();
  await act(async () =>
    [...document.querySelectorAll("button")]
      .filter((candidate) => candidate.textContent === "Suspend")
      .at(-1)
      ?.click(),
  );
  state = "suspended";
  await clickButton("Cancel");
  expect(document.querySelector("[role=dialog]")).toBeNull();
  expect(text()).toContain("Suspended");
});

it("ignores a slow customer list answer for an earlier filter", async () => {
  let answerFirst!: (response: Response) => void;
  const page = (email: string) =>
    Response.json({ customers: [{ ...summary, email }], nextCursor: null });
  reply
    .mockImplementationOnce(
      () => new Promise((resolve) => (answerFirst = resolve)),
    )
    .mockImplementation(async () => page("new@example.test"));
  await mount(<CustomerList />);
  fireEvent.change(document.querySelector("input[name=search]")!, {
    target: { value: "new" },
  });
  await submitTopUp();
  expect(text()).toContain("new@example.test");
  await act(async () => answerFirst(page("old@example.test")));
  await settle();
  expect(text()).toContain("new@example.test");
  expect(text()).not.toContain("old@example.test");
});

it("ignores a slow audit answer and empties the filter box on clear", async () => {
  let answerFirst!: (response: Response) => void;
  const page = (action: string) =>
    Response.json({
      entries: [
        {
          id: crypto.randomUUID(),
          occurredAt: "2026-12-20T09:00:00.000Z",
          actor: "admin@example.test",
          action,
          target: null,
          outcome: "succeeded",
          reason: null,
          previous: null,
          next: null,
        },
      ],
      nextCursor: null,
    });
  reply
    .mockImplementationOnce(
      () => new Promise((resolve) => (answerFirst = resolve)),
    )
    .mockImplementation(async () => page("brand.new-action"));
  await mount(<AuditLog />);
  const input = document.querySelector<HTMLInputElement>("input[name=action]")!;
  fireEvent.change(input, { target: { value: "brand.new-action" } });
  await submitTopUp();
  await act(async () => answerFirst(page("brand.old-action")));
  await settle();
  expect(text()).toContain("brand.new-action");
  expect(text()).not.toContain("brand.old-action");
  await clickButton("Clear filter");
  expect(input.value).toBe("");
});
