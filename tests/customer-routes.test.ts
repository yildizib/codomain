import { expect, it, vi } from "vitest";
import { versionSettingsSchema } from "../contracts/src/mcp-sites";
import { resolveCustomerRoute } from "../modules/publishing/src/domain/customer-routes";
import { saveDraftRouting } from "../modules/content/src/infrastructure/site-draft";
import { SiteIndexing1765756806650 } from "../modules/sites/src/infrastructure/migrations/1765756806650-site-indexing";

const routes = [
  { from: "/old*", to: "/archive", status: 301, preserveQuery: false },
  { from: "/old/view*", to: "/view", status: 302, preserveQuery: true },
  { from: "/old/view/item", to: "/item", status: 301, preserveQuery: false },
  { from: "/robots.txt", to: "/item", status: 301, preserveQuery: false },
] as const;
const manifest = new Set([
  "index.html",
  "Gallery/index.html",
  "Gallery/logo.png",
  "docs/Guide.txt",
  "404.html",
]);
const find = (uri: string, navigation = true, spa = true) =>
  resolveCustomerRoute({ uri, manifest, navigation, spa, redirects: routes });

it("advances the guarded draft revision only when routing changes", async () => {
  const update = vi
    .fn()
    .mockResolvedValueOnce({ affected: 1 })
    .mockResolvedValueOnce({ affected: 0 });
  const manager = {
    getRepository: () => ({ update }),
  } as unknown as Parameters<typeof saveDraftRouting>[0];
  const siteId = crypto.randomUUID();
  const guard = { draftId: crypto.randomUUID(), revision: 1 };
  expect(
    await saveDraftRouting(
      manager,
      siteId,
      guard,
      { spa: false },
      { spa: false },
    ),
  ).toEqual({ status: "unchanged", ...guard });
  expect(update).not.toHaveBeenCalled();
  expect(
    await saveDraftRouting(
      manager,
      siteId,
      guard,
      { spa: true },
      { spa: false },
    ),
  ).toEqual({ status: "saved", draftId: guard.draftId, revision: 2 });
  expect(update).toHaveBeenLastCalledWith(
    { siteId, id: guard.draftId, revision: guard.revision },
    { revision: 2, settings: { spa: true } },
  );
  expect(
    await saveDraftRouting(
      manager,
      siteId,
      guard,
      { spa: true },
      { spa: false },
    ),
  ).toEqual({ status: "stale" });
});

it("does not remove live indexing preferences on migration reversal", async () => {
  const migration = new SiteIndexing1765756806650();
  const existsBy = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const runner = {
    manager: { getRepository: () => ({ existsBy }) },
    addColumn: vi.fn(),
    dropColumn: vi.fn(),
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(runner.addColumn).toHaveBeenCalledWith(
    "sites_site",
    expect.objectContaining({ name: "live_indexing", default: true }),
  );
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(runner.dropColumn).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(runner.dropColumn).toHaveBeenCalledWith("sites_site", "live_indexing");
});

it("prioritizes exact and most-specific redirects, preserves queries only by rule and exempts discovery files", () => {
  expect(find("/old%2Fview")).toEqual({ kind: "missing" });
  expect(find("/old/view/item?ref=1")).toEqual({
    kind: "redirect",
    status: 301,
    location: "/item",
  });
  expect(find("/old/view/other?ref=1")).toEqual({
    kind: "redirect",
    status: 302,
    location: "/view?ref=1",
  });
  expect(find("/old/view/other")).toEqual({
    kind: "redirect",
    status: 302,
    location: "/view",
  });
  expect(find("/old?ref=1")).toEqual({
    kind: "redirect",
    status: 301,
    location: "/archive",
  });
  expect(find("/robots.txt")).toEqual({
    kind: "discovery",
    path: "/robots.txt",
  });
  expect(find("/sitemap.xml")).toEqual({
    kind: "discovery",
    path: "/sitemap.xml",
  });
});

it("resolves exact files and directory indexes before SPA and keeps misses at 404", () => {
  expect(find("/")).toEqual({ kind: "file", path: "index.html", status: 200 });
  expect(find("/Gallery")).toEqual({
    kind: "file",
    path: "Gallery/index.html",
    status: 200,
  });
  expect(find("/Gallery/")).toEqual({
    kind: "file",
    path: "Gallery/index.html",
    status: 200,
  });
  expect(find("/Gallery/logo.png", false)).toEqual({
    kind: "file",
    path: "Gallery/logo.png",
    status: 200,
  });
  expect(find("/client-route")).toEqual({
    kind: "file",
    path: "index.html",
    status: 200,
  });
  for (const path of [
    "/gallery",
    "/gallery/",
    "/Docs",
    "/missing.js",
    "/docs/guide.txt",
  ])
    expect(find(path)).toEqual({ kind: "file", path: "404.html", status: 404 });
  expect(find("/client-route", false)).toEqual({
    kind: "file",
    path: "404.html",
    status: 404,
  });
  expect(find("/client-route", true, false)).toEqual({
    kind: "file",
    path: "404.html",
    status: 404,
  });
  expect(
    resolveCustomerRoute({
      uri: "/missing",
      manifest: new Set(),
      redirects: [],
      navigation: true,
      spa: true,
    }),
  ).toEqual({ kind: "missing" });
});

it("rejects cross-site, regex, duplicate, chained and looping redirect settings", () => {
  const rule = (from: string, to: string) => ({ from, to, status: 301 });
  for (const redirects of [
    [rule("/old", "//example.test")],
    [rule("/a.*", "https://example.test")],
    [rule("/old", "/new"), rule("/old", "/else")],
    [rule("/old", "/new"), rule("/new", "/else")],
    [rule("/old*", "/old/item")],
  ])
    expect(versionSettingsSchema.safeParse({ redirects }).success).toBe(false);
  expect(versionSettingsSchema.safeParse({ redirects: routes }).success).toBe(
    true,
  );
});
