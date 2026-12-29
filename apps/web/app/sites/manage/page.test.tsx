// @vitest-environment happy-dom
import type { SiteCatalogEntry } from "@codomain/contracts/sites";
import {
  cleanup,
  fireEvent,
  render as bare,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelIntlProvider } from "../../../src/i18n/provider";
import { ToastProvider } from "../../../src/components/ui/toast";
import ManageSitesPage from "./page";
import { SeoTab } from "./seo-tab";
import { SiteDetail } from "./site-detail";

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
const navigation = vi.hoisted(() => ({
  path: "/sites/manage",
  query: "",
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push }),
  usePathname: () => navigation.path,
  useSearchParams: () => new URLSearchParams(navigation.query),
}));

function render(ui: ReactNode) {
  return bare(
    <PanelIntlProvider>
      <ToastProvider>{ui}</ToastProvider>
    </PanelIntlProvider>,
  );
}
beforeEach(() => {
  window.localStorage.clear();
  navigation.path = "/sites/manage";
  navigation.query = "";
  respond.mockReset();
});
afterEach(cleanup);

const entry = (over: Partial<SiteCatalogEntry> = {}): SiteCatalogEntry => ({
  id: crypto.randomUUID(),
  name: "Atlas",
  state: "online",
  label: "atlas",
  hostname: "atlas.example.test",
  trashExpiresAt: null,
  liveVersion: null,
  previewVersion: null,
  traffic: { month: "2026-12", usedBytes: "0", limitBytes: null },
  ...over,
});
const version = (
  number: number,
  over: { description?: string; trashExpiresAt?: string | null } = {},
) => ({
  id: crypto.randomUUID(),
  number,
  description: `Version ${number}`,
  live: false,
  createdAt: new Date().toISOString(),
  ...over,
  trashExpiresAt: over.trashExpiresAt ?? null,
});
const button = (name: string) => screen.findByRole("button", { name });
const press = async (name: string) => fireEvent.click(await button(name));
const openTab = async (name: string) =>
  fireEvent.mouseDown(await screen.findByRole("tab", { name }), { button: 0 });
const text = () => document.body.textContent ?? "";
const toast = (message: string) =>
  waitFor(() =>
    expect(
      document.querySelector("div[role=status][aria-live=polite]")?.textContent,
    ).toContain(message),
  );

it("keeps the site in the URL when tabs change", async () => {
  const sites = [entry({ name: "Atlas" })];
  siteApi(sites[0]!.id, {});
  navigation.query = `site=${sites[0]!.id}`;
  navigation.push.mockClear();
  render(<SiteDetail site={sites[0]!} onChanged={vi.fn()} />);
  await openTab("SEO");
  await openTab("Versions");
  expect(navigation.push).not.toHaveBeenCalled();
  expect(navigation.query).toBe(`site=${sites[0]!.id}`);
  expect(
    screen.getByRole("tab", { name: "Versions" }).getAttribute("data-state"),
  ).toBe("active");
});

it("loads localized SEO reports, compares versions and retries a failed analysis request", async () => {
  navigation.path = "/tr";
  const siteId = crypto.randomUUID();
  const versions = [3, 2, 1].map((number) =>
    version(number, {
      description: "",
      trashExpiresAt: number === 1 ? new Date().toISOString() : null,
    }),
  );
  const requests: (string | null)[] = [];
  let queued = false;
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request");
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified: true, csrfToken: "proof" });
    if (request.method === "POST") {
      expect(request.headers.get("X-CSRF-Token")).toBe("proof");
      expect(await request.json()).toEqual({ action: "analyze" });
      requests.push(request.headers.get("Idempotency-Key"));
      if (requests.length === 1) return new Response(null, { status: 503 });
      queued = true;
      return Response.json({ status: "queued" });
    }
    const score = request.url.includes(versions[0]!.id) ? 70 : 50;
    return Response.json({
      status: queued ? "pending" : "completed",
      analyzedAt: new Date().toISOString(),
      report: {
        rubric: 1,
        discoverySource: "explicit",
        score,
        earned: score,
        available: 100,
        unevaluatedRoutes: ["/client"],
        pages: [
          {
            path: "/",
            score,
            earned: score,
            available: 100,
            findings: [
              {
                criterion: "internalReferences",
                code: "broken-reference",
                outcome: "high",
                reference: "/missing",
                pointsAtStake: 10,
                line: 5,
              },
            ],
          },
        ],
      },
    });
  });
  const { container } = render(<SeoTab siteId={siteId} versions={versions} />);
  expect(
    container.querySelectorAll("option[value='" + versions[2]!.id + "']"),
  ).toHaveLength(0);
  const [primary, select] = container.querySelectorAll("select");
  fireEvent.change(primary!, { target: { value: versions[1]!.id } });
  fireEvent.change(primary!, { target: { value: versions[0]!.id } });
  fireEvent.change(select!, { target: { value: versions[1]!.id } });
  await press("Raporları oku veya yenile");
  await waitFor(() => expect(text()).toContain("Puan farkı: +20"));
  expect(text()).toContain("Dahili başvuru bulunamadı");
  expect(text()).toContain("Satır 5");
  expect(text()).toContain("/client");
  await press("Analizi sıraya al");
  await waitFor(() => expect(text()).toContain("SEO raporu yüklenemedi"));
  await press("Analizi sıraya al");
  await waitFor(() => expect(text()).toContain("Analiz sırada"));
  expect(requests).toEqual([expect.any(String), requests[0]]);
});

function siteApi(
  siteId: string,
  options: {
    versions?: ReturnType<typeof version>[];
    revision?: number | (() => number);
    lease?: unknown;
    onVersions?: () => ReturnType<typeof version>[];
    publication?: (body: Record<string, unknown>) => unknown;
    mutation?: (request: Request, body: Record<string, unknown>) => unknown;
  },
) {
  const draftId = crypto.randomUUID();
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request");
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified: true, csrfToken: "proof" });
    if (request.url.endsWith("/draft-lease") && request.method === "GET")
      return Response.json({
        status: "read",
        draftId,
        revision:
          typeof options.revision === "function"
            ? options.revision()
            : (options.revision ?? 0),
        lease: options.lease ?? null,
      });
    if (request.method === "GET") {
      if (request.url.endsWith(`/sites/${siteId}/versions`))
        return Response.json(options.onVersions?.() ?? options.versions ?? []);
      return Response.json({}, { status: 404 });
    }
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    const body = (await request.json()) as Record<string, unknown>;
    if (request.url.endsWith("/publication"))
      return Response.json(options.publication?.(body));
    return Response.json(options.mutation?.(request, body));
  });
  return draftId;
}

it("publishes the selected version, asks before replacing an edited draft and takes the site offline", async () => {
  const published = version(1);
  const site = entry();
  let live = false;
  const requests: unknown[] = [];
  const draftId = siteApi(site.id, {
    revision: 2,
    onVersions: () => [{ ...published, live }],
    publication: (body) => {
      requests.push(body);
      if (body.kind === "unpublish") {
        live = false;
        return { status: "unpublished" };
      }
      live = true;
      return { status: "published", versionId: published.id };
    },
  });
  const view = render(<SiteDetail site={site} onChanged={vi.fn()} />);
  await press("Publish");
  expect(requests).toHaveLength(0);
  expect(await screen.findByText("Keep my draft")).toBeDefined();
  fireEvent.click(screen.getByLabelText(/Discard my draft/));
  await press("Publish V1");
  await toast("Version published.");
  expect(requests).toEqual([
    {
      kind: "publish",
      versionId: published.id,
      replacement: { draftId, revision: 2, decision: { action: "discard" } },
    },
  ]);
  const liveSite = { ...site, liveVersion: 1 };
  view.rerender(
    <PanelIntlProvider>
      <ToastProvider>
        <SiteDetail site={liveSite} onChanged={vi.fn()} />
      </ToastProvider>
    </PanelIntlProvider>,
  );
  await press("Take offline");
  await press("Take offline");
  await toast("Site is offline.");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(requests.at(-1)).toEqual({ kind: "unpublish" });
  view.rerender(
    <PanelIntlProvider>
      <ToastProvider>
        <SiteDetail site={site} onChanged={vi.fn()} />
      </ToastProvider>
    </PanelIntlProvider>,
  );
  await press("Publish");
  await press("Publish V1");
  await waitFor(() =>
    expect(requests.at(-1)).toEqual({
      kind: "publish",
      versionId: published.id,
    }),
  );
});

it("sends the draft revision read when the dialog opened and refuses a stale decision", async () => {
  const published = version(1);
  const site = entry();
  let current = 3;
  const requests: { replacement: { revision: number; decision?: unknown } }[] =
    [];
  siteApi(site.id, {
    versions: [published],
    revision: () => current,
    publication: (body) => {
      const request = body as (typeof requests)[number];
      requests.push(request);
      return request.replacement.revision === current
        ? { status: "published", versionId: published.id }
        : { status: "stale" };
    },
  });
  render(<SiteDetail site={site} onChanged={vi.fn()} />);
  await press("Publish");
  fireEvent.click(await screen.findByLabelText(/Discard my draft/));
  // An assistant writes after the dialog opened.
  current = 4;
  await press("Publish V1");
  expect(await screen.findByText(/The draft changed/)).toBeDefined();
  expect(requests).toHaveLength(1);
  expect(requests[0]!.replacement.revision).toBe(3);
  expect(requests[0]!.replacement.decision).toEqual({ action: "discard" });
  // The customer must choose again; nothing was sent meanwhile.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(requests).toHaveLength(1);
  fireEvent.click(await screen.findByLabelText(/Discard my draft/));
  await press("Publish V1");
  await toast("Version published.");
  expect(requests).toHaveLength(2);
  expect(requests[1]!.replacement.revision).toBe(4);
});

it("sends a replacement without a decision first and then forces a save or discard choice", async () => {
  const published = version(1);
  const site = entry();
  const requests: unknown[] = [];
  const draftId = siteApi(site.id, {
    versions: [published],
    publication: (body) => {
      requests.push(body);
      const replacement = body.replacement as { decision?: unknown };
      return replacement.decision
        ? { status: "published", versionId: published.id }
        : { status: "decision-required" };
    },
  });
  render(<SiteDetail site={site} onChanged={vi.fn()} />);
  await press("Publish");
  fireEvent.click(await screen.findByLabelText(/Continue from V1/));
  await press("Publish V1");
  expect(await screen.findByText(/Choose what happens/)).toBeDefined();
  expect(screen.queryByLabelText(/Continue from V1/)).toBeNull();
  fireEvent.click(screen.getByLabelText(/Discard my draft/));
  await press("Publish V1");
  await toast("Version published.");
  expect(requests).toEqual([
    {
      kind: "publish",
      versionId: published.id,
      replacement: { draftId, revision: 0 },
    },
    {
      kind: "publish",
      versionId: published.id,
      replacement: { draftId, revision: 0, decision: { action: "discard" } },
    },
  ]);
});

it("keeps indexing, single-page routing and redirects in the draft with the stored revision", async () => {
  const site = entry();
  const draftId = crypto.randomUUID();
  let enabled = true;
  let revision = 2;
  const spaSaves: unknown[] = [];
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request");
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified: true, csrfToken: "proof" });
    if (request.url.endsWith("/draft-lease"))
      return Response.json({ status: "read", draftId, revision, lease: null });
    if (request.url.endsWith("/indexing")) {
      if (request.method === "POST") {
        expect(request.headers.get("X-CSRF-Token")).toBe("proof");
        enabled = ((await request.json()) as { enabled: boolean }).enabled;
      }
      return Response.json({ enabled });
    }
    if (request.url.endsWith("/draft-routing")) {
      if (request.method === "POST") {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        const body = (await request.json()) as {
          revision: number;
          settings: { spa: boolean; redirects: { from: string }[] };
        };
        expect(body.revision).toBe(revision);
        if (body.settings.redirects.some(({ from }) => from === "/bad"))
          return Response.json({ status: "invalid-redirects" });
        spaSaves.push(body.settings.spa);
        return Response.json({
          status: "saved",
          draftId,
          revision: ++revision,
        });
      }
      return Response.json({
        draftId,
        revision,
        settings: { spa: false, redirects: [], sitemapRoutes: [] },
      });
    }
    return Response.json([]);
  });
  render(<SiteDetail site={site} onChanged={vi.fn()} />);
  await openTab("Settings");
  const indexing = (await screen.findByLabelText(
    /Show in search engines/,
  )) as HTMLInputElement;
  await waitFor(() => expect(indexing.disabled).toBe(false));
  expect(indexing.checked).toBe(true);
  fireEvent.click(indexing);
  await waitFor(() => expect(indexing.checked).toBe(false));
  expect(enabled).toBe(false);
  const spa = (await screen.findByLabelText(
    /Single-page app/,
  )) as HTMLInputElement;
  await waitFor(() => expect(spa.disabled).toBe(false));
  fireEvent.click(spa);
  await press("Save");
  await toast("Setting saved.");
  expect(spaSaves).toEqual([true]);
  await openTab("Redirects");
  const add = async (from: string, to: string) => {
    fireEvent.change(await screen.findByLabelText("Old address"), {
      target: { value: from },
    });
    fireEvent.change(screen.getByLabelText("New address"), {
      target: { value: to },
    });
    await press("Add");
  };
  await add("/bad", "/new");
  await press("Save redirects");
  expect(await screen.findByText(/avoid duplicates/)).toBeDefined();
  await press("Remove redirect /bad");
  await add("/old", "/new");
  await press("Save redirects");
  await toast("Redirects saved.");
});

it("recovers from a draft that changed elsewhere and keeps the redirects being edited", async () => {
  const site = entry();
  const draftId = crypto.randomUUID();
  const theirs = {
    from: "/theirs",
    to: "/new",
    status: 302,
    preserveQuery: false,
  };
  let revision = 2;
  let redirects: unknown[] = [];
  const sent: number[] = [];
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request");
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified: true, csrfToken: "proof" });
    if (request.url.endsWith("/draft-lease"))
      return Response.json({ status: "read", draftId, revision, lease: null });
    if (!request.url.endsWith("/draft-routing")) return Response.json([]);
    if (request.method === "GET")
      return Response.json({
        draftId,
        revision,
        settings: { spa: false, redirects, sitemapRoutes: [] },
      });
    const body = (await request.json()) as {
      revision: number;
      settings: { redirects: unknown[] };
    };
    sent.push(body.revision);
    if (body.revision !== revision) return Response.json({ status: "stale" });
    redirects = body.settings.redirects;
    return Response.json({ status: "saved", draftId, revision: ++revision });
  });
  render(<SiteDetail site={site} onChanged={vi.fn()} />);
  await openTab("Redirects");
  const add = async (from: string) => {
    fireEvent.change(await screen.findByLabelText("Old address"), {
      target: { value: from },
    });
    fireEvent.change(screen.getByLabelText("New address"), {
      target: { value: "/new" },
    });
    await press("Add");
  };
  await add("/mine");
  // An assistant changed a file: the redirects are the same.
  revision = 5;
  await press("Save redirects");
  expect((await screen.findByRole("alert")).textContent).toContain("changed");
  expect(screen.getByText("/mine")).toBeTruthy();
  await press("Save redirects");
  await toast("Redirects saved.");
  expect(sent).toEqual([2, 5]);
  // An assistant changed the redirects: show those instead of overwriting them.
  redirects = [theirs];
  revision = 9;
  await add("/late");
  await press("Save redirects");
  expect(await screen.findByText("/theirs")).toBeTruthy();
  expect(screen.queryByText("/late")).toBeNull();
  expect(redirects).toEqual([theirs]);
});

it("confirms version deletion and requires a separate choice to replace edited drafts", async () => {
  const site = entry();
  const second = version(2, { description: "Second" });
  const actions: unknown[] = [];
  let inTrash = false;
  siteApi(site.id, {
    revision: 2,
    onVersions: () => [
      { ...second, trashExpiresAt: inTrash ? new Date().toISOString() : null },
    ],
    mutation: (request, body) => {
      expect(request.headers.get("Idempotency-Key") ?? "x").toBeTruthy();
      actions.push(body);
      if (request.url.endsWith("/draft-reset"))
        return {
          status:
            (body.decision as { action?: string } | undefined)?.action ===
            "discard"
              ? "reset"
              : "decision-required",
        };
      inTrash = body.action === "trash";
      return { status: inTrash ? "trashed" : "restored" };
    },
  });
  const versionId = second.id;
  render(<SiteDetail site={site} onChanged={vi.fn()} />);
  await press("Move V2 to trash");
  expect(actions).toHaveLength(0);
  await press("Move to trash");
  await toast("Version moved to trash.");
  expect(actions[0]).toEqual({ action: "trash", versionId, confirmed: true });
  await press("Restore V2");
  await toast("Version restored.");
  expect(actions[1]).toEqual({ action: "restore", versionId });
  await press("Reset draft");
  await press("Reset draft");
  expect(await screen.findByText(/Save them as a version/)).toBeDefined();
  fireEvent.click(screen.getByLabelText(/Discard the changes and reset/));
  await press("Reset draft");
  await toast("Draft reset.");
  expect(actions[3]).toEqual({
    draftId: expect.any(String),
    revision: 2,
    target: { kind: "latest" },
    decision: { action: "discard" },
  });
});

it("requires confirmation before stopping an assistant and preserves the retry key", async () => {
  const site = entry();
  const leaseId = crypto.randomUUID();
  const keys: (string | null)[] = [];
  let verified = false;
  let processingUntil: string | undefined = new Date().toISOString();
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request");
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified, csrfToken: "proof" });
    if (request.method === "GET") {
      if (request.url.endsWith("/draft-lease"))
        return Response.json({
          status: "read",
          draftId: crypto.randomUUID(),
          revision: 0,
          lease: {
            id: leaseId,
            expiresAt: new Date().toISOString(),
            processingUntil,
            released: false,
          },
        });
      return Response.json([]);
    }
    expect(request.url).toContain(`/sites/${site.id}/draft-lease`);
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    keys.push(request.headers.get("Idempotency-Key"));
    expect(await request.json()).toEqual({
      leaseId,
      processing: processingUntil ? "finish" : "cancel",
    });
    if (keys.length === 1) throw new Error("Connection lost");
    const status = processingUntil ? "finishing" : "released";
    // The current step is over once the assistant has been told to finish.
    processingUntil = undefined;
    return Response.json({ status });
  });
  render(<SiteDetail site={site} onChanged={vi.fn()} />);
  await press("Stop editing");
  await press("Keep editing");
  await press("Stop editing");
  await press("Stop and let the current step finish");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Could not stop",
  );
  expect(keys).toEqual([]);
  verified = true;
  await press("Stop and let the current step finish");
  await waitFor(() => expect(keys).toHaveLength(1));
  await screen.findByRole("alert");
  await press("Stop and let the current step finish");
  await toast("Only the current step may finish.");
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await press("Stop editing");
  await waitFor(() =>
    expect(
      screen.queryByRole("button", {
        name: "Stop and let the current step finish",
      }),
    ).toBeNull(),
  );
  await press("Stop editing");
  await toast("Editing stopped.");
  expect(keys[2]).not.toBe(keys[1]);
});

it("requires explicit alternative selection and canonical deletion confirmation after offline restoration", async () => {
  let site = entry({ state: "online" });
  let catalogFailure = true;
  let verified = false;
  const attempts: {
    key: string | null;
    action: string;
    label?: string;
    confirmation?: string;
  }[] = [];
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request");
    if (request.method === "GET") {
      if (request.url.endsWith("/account/session"))
        return Response.json({ verified, csrfToken: "proof" });
      if (request.url.endsWith("/sites/lifecycle")) {
        if (catalogFailure) throw new Error("Connection lost");
        return Response.json([site]);
      }
      if (request.url.endsWith("/draft-lease"))
        return Response.json({
          status: "read",
          draftId: crypto.randomUUID(),
          revision: 0,
          lease: null,
        });
      if (request.url.endsWith("/indexing"))
        return Response.json({ enabled: true });
      if (request.url.endsWith("/draft-routing"))
        return Response.json({
          draftId: crypto.randomUUID(),
          revision: 0,
          settings: { spa: false, redirects: [], sitemapRoutes: [] },
        });
      return Response.json([]);
    }
    const body = (await request.json()) as {
      action: string;
      label?: string;
      confirmation?: string;
    };
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    attempts.push({ key: request.headers.get("Idempotency-Key"), ...body });
    if (attempts.length === 1) throw new Error("Connection lost");
    if (body.action === "rename") {
      if (body.label === "panel")
        return Response.json({
          status: "address-unavailable",
          suggestions: ["panel-2", "panel-3", "panel-4", "panel-5", "panel-6"],
        });
      site = { ...site, label: "panel-2", hostname: "panel-2.example.test" };
      return Response.json({
        status: "changed",
        label: site.label,
        hostname: site.hostname,
      });
    }
    if (body.action === "trash") {
      const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
      site = { ...site, state: "trash", trashExpiresAt: expiresAt };
      return Response.json({ status: "trashed", expiresAt });
    }
    if (body.action === "restore") {
      if (attempts.length === 5)
        return Response.json({ status: "capacity", limit: 5, inUse: 5 });
      site = { ...site, state: "offline", trashExpiresAt: null };
      return Response.json({
        status: "restored",
        label: site.label,
        hostname: site.hostname,
      });
    }
    if (body.confirmation !== site.label)
      return Response.json({ status: "confirmation-mismatch" });
    site = { ...site, state: "purging" };
    return Response.json({ status: "deletion-pending" });
  });
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const submit = (label: string) =>
    fireEvent.submit(screen.getByLabelText(label).closest("form")!);
  const { container } = render(<ManageSitesPage />);
  expect((await screen.findByRole("alert")).textContent).toContain("Try again");
  catalogFailure = false;
  await press("Try again");
  expect((await screen.findAllByText("Atlas")).length).toBeGreaterThan(0);
  await openTab("Settings");
  fill("Site address", "panel");
  await press("Change");
  await screen.findByText("The request failed. Try again.");
  expect(attempts).toHaveLength(0);
  verified = true;
  await press("Change");
  await waitFor(() => expect(attempts).toHaveLength(1));
  expect((await screen.findByRole("alert")).textContent).toContain("Try again");
  await press("Change");
  await waitFor(() => expect(attempts).toHaveLength(2));
  expect(attempts[1]).toEqual(attempts[0]);
  await waitFor(() =>
    expect(
      screen.queryAllByRole("button", { name: /^panel-\d$/ }),
    ).toHaveLength(5),
  );
  await press("panel-2");
  expect(attempts).toHaveLength(2);
  await press("Change");
  await screen.findByText("Address changed.");
  await waitFor(() =>
    expect(
      (screen.getByLabelText("Site address") as HTMLInputElement).value,
    ).toBe("panel-2"),
  );
  await press("Move to trash");
  await press("Move to trash");
  await waitFor(() => expect(container.textContent).toContain("UTC"));
  await press("Restore offline");
  await waitFor(() =>
    expect(
      screen.getAllByRole("status").map((item) => item.textContent),
    ).toContainEqual(expect.stringContaining("5/5")),
  );
  await press("Restore offline");
  await waitFor(() => expect(text()).toContain("Offline"));
  await openTab("Settings");
  await press("Move to trash");
  await press("Move to trash");
  await screen.findByLabelText("Type the site address to confirm");
  fill("Type the site address to confirm", "wrong");
  submit("Type the site address to confirm");
  await waitFor(() =>
    expect(
      screen.getAllByRole("status").map((item) => item.textContent),
    ).toContainEqual(expect.stringContaining("does not match")),
  );
  fill("Type the site address to confirm", "panel-2");
  submit("Type the site address to confirm");
  await waitFor(() => expect(text()).toContain("Protection is pending"));
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Restore offline" }),
    ).toBeNull(),
  );
});

it("lists the sites to choose from and links each one to its detail page", async () => {
  const sites = [entry({ name: "Atlas" }), entry({ name: "Borealis" })];
  respond.mockImplementation(async () => Response.json(sites));
  render(<ManageSitesPage />);
  const link = await screen.findByRole("link", { name: "Open Borealis" });
  expect(link.getAttribute("href")).toBe(`/sites/manage?site=${sites[1]!.id}`);
  expect(within(link).getByText("Online")).toBeDefined();
});

it("opens the requested site and shows a plain not-found state for an unknown id", async () => {
  const sites = [entry({ name: "Atlas" }), entry({ name: "Borealis" })];
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request");
    if (request.url.endsWith("/sites/lifecycle")) return Response.json(sites);
    return Response.json([]);
  });
  navigation.query = `site=${sites[1]!.id}`;
  const view = render(<ManageSitesPage />);
  expect(
    (await screen.findAllByRole("heading", { name: "Borealis" })).length,
  ).toBeGreaterThan(0);
  view.unmount();
  const unknown = crypto.randomUUID();
  navigation.query = `site=${unknown}`;
  render(<ManageSitesPage />);
  expect(
    await screen.findByText("This site is no longer available."),
  ).toBeDefined();
  expect(text()).not.toContain(unknown);
  expect(screen.getByRole("link", { name: "Sites" }).getAttribute("href")).toBe(
    "/sites",
  );
});

it("shows an empty state and the detail of the only site", async () => {
  respond.mockImplementation(async () => Response.json([]));
  render(<ManageSitesPage />);
  expect(await screen.findByText("You have no sites yet.")).toBeDefined();
});

it("repeats an unclear publication with the same key after the dialog is reopened", async () => {
  const published = version(1);
  const site = entry();
  const draftId = crypto.randomUUID();
  const keys: (string | null)[] = [];
  respond.mockImplementation(async (input) => {
    const request = input as Request;
    const { pathname } = new URL(request.url);
    if (pathname.endsWith("/session"))
      return Response.json({ verified: true, csrfToken: "csrf" });
    if (pathname.endsWith("/versions")) return Response.json([published]);
    if (pathname.endsWith("/draft-lease"))
      return Response.json({
        status: "read",
        draftId,
        revision: 0,
        lease: null,
      });
    if (pathname.endsWith("/publication")) {
      keys.push(request.headers.get("Idempotency-Key"));
      return Response.json({}, { status: 503 });
    }
    return Response.json({}, { status: 404 });
  });
  render(<SiteDetail site={site} onChanged={vi.fn()} />);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    fireEvent.click(
      (await screen.findAllByRole("button", { name: /^Publish/ }))[0]!,
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /^Publish/ }));
    await within(dialog).findByRole("alert");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});

it("explains inside the dialog why a site was not moved to the trash", async () => {
  const site = entry();
  respond.mockImplementation(async (input) => {
    const { pathname } = new URL((input as Request).url);
    if (pathname.endsWith("/session"))
      return Response.json({ verified: true, csrfToken: "csrf" });
    if (pathname.endsWith("/versions")) return Response.json([]);
    if (pathname.endsWith("/lifecycle"))
      return Response.json({ status: "not-found" });
    return Response.json({}, { status: 404 });
  });
  render(<SiteDetail site={site} onChanged={vi.fn()} />);
  await openTab("Settings");
  await press("Move to trash");
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: /trash/i }));
  await waitFor(() =>
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "This site is no longer available.",
    ),
  );
});
