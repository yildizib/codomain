// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../src/i18n/provider";
import { AuditLog } from "./audit-log";
import { CustomerPage } from "./customer-page";
import { CustomerList } from "./customers";
import { SupportGate } from "./support";
import { TopUpDialog } from "./traffic-top-up";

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
const gigabyte = 1024 ** 3;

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
      trafficLimitBytes: String(5 * gigabyte),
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
  expect(text()).toContain("Add traffic");
  expect(text()).toContain("Start support");
  expect(text()).toContain("End all sessions");
  expect(text()).not.toContain(siteId);
  expect(urls()[1]?.pathname).toBe(`/api/v1/admin/customers/${accountId}`);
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
  reply.mockImplementation(async () => Response.json({}, { status: 500 }));
  await mount(
    <SupportGate>
      <CustomerPage accountId={accountId} />
    </SupportGate>,
  );
  expect(text()).toContain("This customer could not be loaded.");
});

async function topUp(onApplied = vi.fn()) {
  await mount(
    <TopUpDialog
      accountId={accountId}
      site={{ id: siteId, name: "Owner site" }}
      onClose={vi.fn()}
      onApplied={onApplied}
    />,
  );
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
