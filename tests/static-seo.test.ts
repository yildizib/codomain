import {
  compareSeoReports,
  seoFindingRemedy,
  seoReportSchema,
} from "../contracts/src/seo";
import { expect, it, vi } from "vitest";
import {
  scoreSeoFindings,
  seoRubric,
} from "../modules/publishing/src/domain/seo-score";
import {
  normalizePageLink,
  sitemapRoutesAreValid,
} from "../modules/publishing/src/domain/seo-paths";
import { analyzeSeoPage } from "../modules/publishing/src/infrastructure/analyze-html";
import { readSitemap } from "../modules/publishing/src/infrastructure/read-sitemap";
import {
  analyzeSeoSnapshot,
  validateSnapshotSitemap,
} from "../modules/publishing/src/infrastructure/analyze-snapshot";

const origin = new URL("http://fixture.codomain.test");
const manifest = new Set(["index.html", "about/index.html", "images/logo.png"]);

it("grades the approved rubric without penalizing unevaluated checks", () => {
  expect(
    Object.values(seoRubric).reduce((total, weight) => total + weight, 0),
  ).toBe(100);
  expect(scoreSeoFindings([])).toEqual({
    earned: 0,
    available: 0,
    score: null,
  });
  expect(
    scoreSeoFindings([
      { criterion: "metadata", outcome: "pass" },
      { criterion: "mobile", outcome: "high" },
      {
        criterion: "internalReferences",
        outcome: "unevaluated",
      },
    ]),
  ).toEqual({ earned: 20, available: 25, score: 80 });
});

it("validates sitemap paths against the case-sensitive manifest and supported SPA routes", () => {
  const wrap = (lines: string) =>
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${lines}</urlset>`;
  const location = (url: string) => `<url><loc>${url}</loc></url>`;
  expect(
    readSitemap(
      wrap(location(`${origin.href}about/`)),
      origin,
      manifest,
      false,
    ),
  ).toEqual(["/about/"]);
  expect(
    readSitemap(
      wrap(location(`${origin.href}About/`)),
      origin,
      manifest,
      false,
    ),
  ).toBeUndefined();
  expect(
    readSitemap(
      wrap(location("https://unrelated.test/")),
      origin,
      manifest,
      false,
    ),
  ).toBeUndefined();
  expect(
    readSitemap(wrap(location("/about/")), origin, manifest, false),
  ).toBeUndefined();
  expect(
    readSitemap(wrap("<url><loc></loc></url>"), origin, manifest, false),
  ).toBeUndefined();
  expect(
    readSitemap(`${wrap("")}<more>`, origin, manifest, false),
  ).toBeUndefined();
  expect(
    readSitemap(
      `<!DOCTYPE urlset>${wrap(location(origin.href))}`,
      origin,
      manifest,
      false,
    ),
  ).toBeUndefined();
  expect(
    sitemapRoutesAreValid(["/about/", "/client-route"], manifest, true),
  ).toBe(true);
  expect(
    sitemapRoutesAreValid(["/about/", "/images/logo.png"], manifest, true),
  ).toBe(false);
  expect(sitemapRoutesAreValid(["/about/", "/about/"], manifest, true)).toBe(
    false,
  );
  expect(normalizePageLink("http://[invalid", origin)).toBeUndefined();
});

it("detects broken static references, keeps SPA guesses unevaluated and does not interpret scripts", () => {
  const html = `<!doctype html><html lang="en"><head><title>Site</title><meta name="description" content="A site">
    <meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="canonical" href="${origin.href}"><meta property="og:title" content="Site">
    <meta property="og:description" content="A site"><meta property="og:image" content="/images/logo.png">
    <script type="application/ld+json">{"@type":"WebSite"}</script></head><body>
    <h1>Site</h1><img src="/images/logo.png" alt=""><a href="/about/">About</a>
    </body></html>`;
  const clean = analyzeSeoPage({
    path: "index.html",
    html,
    manifest,
    origin,
    spa: false,
    discovery: "valid",
  });
  expect(clean.score).toBe(100);
  const mixed = analyzeSeoPage({
    path: "index.html",
    manifest,
    origin,
    spa: true,
    discovery: "missing",
    html: '<script>throw new Error("must not execute")</script><script type="application/ld+json">{</script><a href="/client-route">SPA</a><link rel="stylesheet" href="/missing.css">',
  });
  expect(mixed.findings).toContainEqual({
    criterion: "internalReferences",
    code: "spa-route",
    outcome: "unevaluated",
    reference: "/client-route",
    line: 1,
    pointsAtStake: 0,
  });
  expect(mixed.findings).toContainEqual({
    criterion: "internalReferences",
    code: "broken-reference",
    outcome: "medium",
    reference: "/missing.css",
    line: 1,
    pointsAtStake: 10,
  });
  expect(mixed.findings).toContainEqual({
    criterion: "structuredData",
    code: "structured-data",
    outcome: "medium",
    pointsAtStake: 10,
  });
  expect(mixed.score).toBeLessThan(clean.score ?? 0);
});

it("uses only verified snapshot inputs, prefers supplied routes, and compares persisted scores", async () => {
  const body = new Map([
    [
      "main",
      '<title>Home</title><a href="/client-route">Client route</a><script src="https://outside.test/site.js"></script>',
    ],
    ["about", "<h1>About</h1>"],
    ["robots", "User-agent: *\nDisallow: /"],
    [
      "map",
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}client-route</loc></url><url><loc>${origin}</loc></url></urlset>`,
    ],
  ]);
  const read = vi.fn(async (sha256: string) => {
    const content = body.get(sha256);
    if (!content) throw new Error("Unexpected read");
    return content;
  });
  const pages = [
    { path: "index.html", sha256: "main" },
    { path: "about/index.html", sha256: "about" },
  ];
  const sitemap = { path: "sitemap.xml", sha256: "map" };
  const robots = { path: "robots.txt", sha256: "robots" };
  const input = {
    origin,
    read,
    files: [...pages, sitemap],
    settings: { spa: true, sitemapRoutes: ["/about/"] },
  };
  expect(await validateSnapshotSitemap(input)).toBe(true);
  const report = seoReportSchema.parse(await analyzeSeoSnapshot(input));
  expect(report).toMatchObject({
    discoverySource: "sitemap",
    unevaluatedRoutes: ["/client-route"],
    pages: [
      {
        path: "/about/",
        findings: expect.arrayContaining([
          expect.objectContaining({ code: "sitemap-missing" }),
        ]),
      },
      {
        path: "/",
        available: 90,
        findings: expect.arrayContaining([
          expect.objectContaining({ code: "sitemap-valid" }),
        ]),
      },
    ],
  });
  expect(new Set(read.mock.calls.map(([hash]) => hash))).toEqual(
    new Set(["main", "about", "map"]),
  );
  const explicit = await analyzeSeoSnapshot({ ...input, files: pages });
  expect(explicit.discoverySource).toBe("explicit");
  const discoveredInput = {
    ...input,
    files: pages,
    settings: { spa: true, sitemapRoutes: [] },
  };
  expect(await validateSnapshotSitemap(discoveredInput)).toBe(true);
  const discovered = seoReportSchema.parse(
    await analyzeSeoSnapshot(discoveredInput),
  );
  expect(discovered.discoverySource).toBe("discovered");
  expect(compareSeoReports(discovered, report)?.pages).toContainEqual({
    path: "/about/",
    change: 10,
  });
  expect(compareSeoReports(discovered, null)).toBeNull();
  expect(seoFindingRemedy("broken-reference", "tr")).toContain("harf");
  const blocked = await analyzeSeoSnapshot({
    ...input,
    files: [...pages, robots],
  });
  expect(blocked.pages[0]?.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: "robots-blocks-root" }),
    ]),
  );
  body.set(
    "robots",
    "User-agent: *\nDisallow: /\nAllow: /\nUser-agent: ExampleBot\nDisallow: /",
  );
  const permitted = await analyzeSeoSnapshot({
    ...input,
    files: [...pages, robots],
  });
  expect(permitted.pages[0]?.findings).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: "robots-blocks-root" }),
    ]),
  );
  body.set("robots", "Sitemap: https://old-address.test/sitemap.xml");
  const stale = await analyzeSeoSnapshot({
    ...input,
    files: [...pages, robots],
  });
  expect(stale.pages[0]?.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: "sitemap-invalid" }),
    ]),
  );
  body.set("map", "<invalid/>");
  expect(await validateSnapshotSitemap(input)).toBe(false);
  expect((await analyzeSeoSnapshot(input)).pages[0]?.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: "sitemap-invalid" }),
    ]),
  );
  const reads = read.mock.calls.length;
  expect(
    await validateSnapshotSitemap({
      ...input,
      settings: { spa: false, sitemapRoutes: ["/missing"] },
    }),
  ).toBe(false);
  expect(read).toHaveBeenCalledTimes(reads);
});
