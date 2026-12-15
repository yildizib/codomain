import {
  exactStaticPath,
  normalizePageLink,
  publicPagePath,
  sitemapRoutesAreValid,
} from "../domain/seo-paths.js";
import { analyzeSeoPage } from "./analyze-html.js";
import { readSitemap } from "./read-sitemap.js";

type SnapshotFile = { path: string; sha256: string };
type SnapshotSettings = { spa: boolean; sitemapRoutes: string[] };
type SnapshotInput = {
  files: SnapshotFile[];
  settings: SnapshotSettings;
  origin: URL;
  read: (sha256: string) => Promise<string>;
};

export async function validateSnapshotSitemap(input: SnapshotInput) {
  const manifest = new Set(input.files.map(({ path }) => path));
  if (
    !sitemapRoutesAreValid(
      input.settings.sitemapRoutes,
      manifest,
      input.settings.spa,
    )
  )
    return false;
  const supplied = input.files.find(({ path }) => path === "sitemap.xml");
  if (!supplied) return true;
  return (
    readSitemap(
      await input.read(supplied.sha256),
      input.origin,
      manifest,
      input.settings.spa,
    ) !== undefined
  );
}

export async function analyzeSeoSnapshot(input: SnapshotInput) {
  const manifest = new Set(input.files.map(({ path }) => path));
  const supplied = input.files.find(({ path }) => path === "sitemap.xml");
  const robots = input.files.find(({ path }) => path === "robots.txt");
  const sitemap = supplied
    ? readSitemap(
        await input.read(supplied.sha256),
        input.origin,
        manifest,
        input.settings.spa,
      )
    : input.settings.sitemapRoutes;
  const robotsText = robots ? await input.read(robots.sha256) : "";
  const directives = robotsText
    .split(/\r?\n/)
    .map((line) => line.split("#", 1)[0]?.trim() ?? "");
  let globalGroup = false;
  let previousWasAgent = false;
  let blocked = false;
  let allowsRoot = false;
  for (const line of directives) {
    if (!line || /^sitemap:/i.test(line)) continue;
    if (/^user-agent:/i.test(line)) {
      globalGroup =
        (previousWasAgent && globalGroup) || /^user-agent:\s*\*$/i.test(line);
      previousWasAgent = true;
      continue;
    }
    previousWasAgent = false;
    if (globalGroup && /^disallow:\s*\/$/i.test(line)) blocked = true;
    if (globalGroup && /^allow:\s*\/$/i.test(line)) allowsRoot = true;
  }
  blocked = blocked && !allowsRoot;
  const staleRobotsSitemap = directives.some(
    (line) =>
      /^sitemap:/i.test(line) &&
      !normalizePageLink(line.slice("sitemap:".length).trim(), input.origin),
  );
  const html = input.files
    .filter(({ path }) => /\.html?$/i.test(path))
    .sort((left, right) =>
      left.path < right.path ? -1 : left.path === right.path ? 0 : 1,
    );
  const routes = sitemap?.length
    ? sitemap
    : html.map(({ path }) => publicPagePath(path));
  const manifestRoutes = new Set(
    routes.map((route) => exactStaticPath(route, manifest)),
  );
  const unevaluatedRoutes = routes.filter(
    (route) => !exactStaticPath(route, manifest),
  );
  const pages = [];
  for (const file of html) {
    const discovery =
      (supplied && !sitemap) || blocked || staleRobotsSitemap
        ? "invalid"
        : manifestRoutes.has(file.path)
          ? "valid"
          : "missing";
    pages.push(
      analyzeSeoPage({
        path: file.path,
        html: await input.read(file.sha256),
        origin: input.origin,
        manifest,
        spa: input.settings.spa,
        discovery,
        blockedByRobots: blocked,
      }),
    );
  }
  const available = pages.reduce((sum, page) => sum + page.available, 0);
  const earned = pages.reduce((sum, page) => sum + page.earned, 0);
  return {
    rubric: 1,
    discoverySource: supplied
      ? ("sitemap" as const)
      : input.settings.sitemapRoutes.length
        ? ("explicit" as const)
        : ("discovered" as const),
    score: available ? Math.round((earned / available) * 100) : null,
    available,
    earned,
    unevaluatedRoutes,
    pages,
  };
}
