// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../src/i18n/provider";
import SitesPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/sites",
}));

type Call = {
  method: string;
  path: string;
  key: string | null;
  csrf: string | null;
  body: unknown;
};
const calls = vi.hoisted(() => [] as unknown[]);
const handlers = vi.hoisted(
  () => new Map<string, (call: unknown) => unknown>(),
);
vi.mock("../../src/api-client", () => ({
  createPanelApi: () => {
    const send =
      (method: string) => async (path: string, options?: unknown) => {
        const init = (options ?? {}) as {
          params?: { header?: Record<string, string> };
          headers?: Record<string, string>;
          body?: unknown;
        };
        const call: Call = {
          method,
          path,
          key: init.params?.header?.["Idempotency-Key"] ?? null,
          csrf: init.headers?.["X-CSRF-Token"] ?? null,
          body: init.body,
        };
        calls.push(call);
        const handler = handlers.get(`${method} ${path}`);
        if (!handler) throw new Error(`Unexpected ${method} ${path}`);
        const data = handler(call);
        return { data, response: { status: data === undefined ? 500 : 200 } };
      };
    return { GET: send("GET"), POST: send("POST") };
  },
}));

const typedCalls = () => calls as Call[];
const site = (over: Record<string, unknown>) => ({
  id: "11111111-1111-4111-8111-111111111111",
  name: "Atlas Architecture",
  state: "online",
  label: "atlas",
  hostname: "atlas.example.test",
  trashExpiresAt: null,
  liveVersion: 4,
  previewVersion: 5,
  traffic: {
    month: "2026-12",
    usedBytes: "12500000",
    limitBytes: "1000000000",
  },
  ...over,
});

let catalog: unknown[];
let verified: boolean;
beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("codomain-language", "en");
  calls.length = 0;
  handlers.clear();
  catalog = [];
  verified = true;
  handlers.set("GET /api/v1/sites/lifecycle", () => catalog);
  handlers.set("GET /api/v1/account/session", () => ({
    verified,
    csrfToken: "proof",
  }));
});
afterEach(cleanup);

const open = () =>
  render(
    <PanelIntlProvider>
      <SitesPage />
    </PanelIntlProvider>,
  );

it("lists sites with their versions and traffic, and plain words for missing data", async () => {
  catalog = [
    site({}),
    site({
      id: "22222222-2222-4222-8222-222222222222",
      name: "Deniz Cafe",
      label: "deniz",
      hostname: "deniz.example.test",
      liveVersion: null,
      previewVersion: null,
      traffic: null,
    }),
    site({
      id: "33333333-3333-4333-8333-333333333333",
      name: "Portfolio",
      state: "offline",
      hostname: "portfolio.example.test",
      liveVersion: null,
      previewVersion: null,
      traffic: { month: "2026-12", usedBytes: "0", limitBytes: null },
    }),
  ];
  open();
  const list = await screen.findByRole("list", { name: "Your sites" });
  const [atlas, deniz, portfolio] = within(list).getAllByRole("listitem");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sites");
  expect(screen.getByText("3 sites")).toBeDefined();
  expect(atlas?.textContent).toContain("V4 live");
  expect(atlas?.textContent).toContain("V5 in preview");
  expect(atlas?.textContent).toContain("12.5 MB of 1 GB this month");
  expect(within(atlas!).getByRole("link").getAttribute("href")).toBe(
    "/sites/manage?site=11111111-1111-4111-8111-111111111111",
  );
  expect(deniz?.textContent).toContain("Live");
  expect(deniz?.textContent).toContain("No traffic data yet");
  expect(deniz?.textContent).not.toMatch(/null|V0/);
  expect(portfolio?.textContent).toContain("Not live");
  expect(portfolio?.textContent).toContain("0 B this month");
});

it("shows an empty state and an error with a retry", async () => {
  open();
  expect(await screen.findByText("You have no sites yet")).toBeDefined();
  cleanup();
  handlers.set("GET /api/v1/sites/lifecycle", () => undefined);
  open();
  expect(
    await screen.findByText("Your sites could not be loaded."),
  ).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
});

it("keeps the retry key after a lost response and requires explicit selection and submission of an alternative", async () => {
  open();
  await screen.findByText("You have no sites yet");
  const answers: unknown[] = [
    undefined,
    {
      status: "address-unavailable",
      suggestions: ["atlas-2", "atlas-3", "atlas-4", "atlas-5", "atlas-6"],
    },
    { status: "created", hostname: "atlas-2.example.test" },
    { status: "capacity", inUse: 5, limit: 5 },
  ];
  handlers.set("POST /api/v1/sites", () => answers.shift());
  const posts = () => typedCalls().filter(({ method }) => method === "POST");
  fireEvent.click(screen.getAllByRole("button", { name: "New site" })[0]!);
  const dialog = await screen.findByRole("dialog", { name: "New site" });
  fireEvent.change(within(dialog).getByLabelText("Site name"), {
    target: { value: "Atlas" },
  });
  fireEvent.change(within(dialog).getByLabelText("Address"), {
    target: { value: "atlas" },
  });
  const submit = async () => {
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Create site" }),
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "Create site" }),
      ).toHaveProperty("disabled", false),
    );
  };

  verified = false;
  await submit();
  expect((await within(dialog).findByRole("alert")).textContent).toMatch(
    /Sign in/,
  );
  expect(posts()).toHaveLength(0);

  verified = true;
  await submit();
  expect(await within(dialog).findByText(/Try again/)).toBeDefined();
  await submit();
  expect(posts()[1]?.key).toBe(posts()[0]?.key);
  expect(posts()[0]?.key).toMatch(/^[a-f0-9-]{36}$/);
  expect(posts()[0]?.csrf).toBe("proof");
  const alternative = await within(dialog).findByRole("button", {
    name: "atlas-2",
  });
  fireEvent.click(alternative);
  expect(posts()).toHaveLength(2);

  await submit();
  expect(posts()[2]?.body).toMatchObject({ label: "atlas-2", name: "Atlas" });
  expect(posts()[2]?.key).not.toBe(posts()[1]?.key);
  expect(await screen.findByText(/atlas-2\.example\.test/)).toBeDefined();
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.click(screen.getAllByRole("button", { name: "New site" })[0]!);
  const again = await screen.findByRole("dialog", { name: "New site" });
  fireEvent.change(within(again).getByLabelText("Site name"), {
    target: { value: "Atlas" },
  });
  fireEvent.change(within(again).getByLabelText("Address"), {
    target: { value: "atlas" },
  });
  fireEvent.click(within(again).getByRole("button", { name: "Create site" }));
  expect((await within(again).findByRole("alert")).textContent).toContain(
    "(5/5)",
  );
});

it("restores a site from the trash and deletes one only after typing its address", async () => {
  catalog = [
    site({
      id: "44444444-4444-4444-8444-444444444444",
      name: "Old Shop",
      state: "trash",
      label: "oldshop",
      hostname: "oldshop.example.test",
      trashExpiresAt: "2026-12-31T10:00:00.000Z",
      liveVersion: null,
      previewVersion: null,
      traffic: null,
    }),
  ];
  const results: unknown[] = [
    { status: "restored", label: "oldshop", hostname: "oldshop.example.test" },
    { status: "deletion-pending" },
  ];
  handlers.set("POST /api/v1/sites/lifecycle", () => results.shift());
  open();
  const heading = await screen.findByRole("heading", { name: "Trash" });
  expect(heading).toBeDefined();
  expect(screen.getByText(/Restore before/)).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Restore" }));
  expect(await screen.findByText("Site restored offline.")).toBeDefined();
  const restore = typedCalls().find(({ method }) => method === "POST");
  expect(restore?.body).toMatchObject({ action: "restore" });
  expect(restore?.key).toMatch(/^[a-f0-9-]{36}$/);

  fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Delete Old Shop permanently?",
  });
  const confirm = within(dialog).getByRole("button", {
    name: "Delete permanently",
  });
  expect(confirm).toHaveProperty("disabled", true);
  fireEvent.change(within(dialog).getByLabelText("Type oldshop to confirm"), {
    target: { value: "oldshop" },
  });
  fireEvent.click(confirm);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(
    typedCalls()
      .filter(({ method }) => method === "POST")
      .at(-1)?.body,
  ).toMatchObject({ action: "purge", confirmation: "oldshop" });
});

it("reports a restore the server refuses", async () => {
  catalog = [
    site({
      id: "44444444-4444-4444-8444-444444444444",
      name: "Old Shop",
      state: "trash",
      trashExpiresAt: "2026-12-31T10:00:00.000Z",
    }),
  ];
  handlers.set("POST /api/v1/sites/lifecycle", () => ({
    status: "capacity",
    inUse: 5,
    limit: 5,
  }));
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
  expect((await screen.findByRole("alert")).textContent).toContain("(5/5)");
});
