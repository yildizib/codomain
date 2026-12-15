import { draftPathCandidates } from "./draft-delivery.js";

export function exactStaticPath(pathname: string, paths: ReadonlySet<string>) {
  return draftPathCandidates(pathname).find((candidate) =>
    paths.has(candidate),
  );
}

export function publicPagePath(path: string) {
  if (path === "index.html") return "/";
  return path.endsWith("/index.html")
    ? `/${path.slice(0, -"index.html".length)}`
    : `/${path}`;
}

export function normalizePageLink(reference: string, base: URL) {
  try {
    const url = new URL(reference, base);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.hostname !== base.hostname ||
      url.port ||
      url.username ||
      url.password
    )
      return undefined;
    return url.pathname;
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}

export function sitemapRoutesAreValid(
  routes: readonly string[],
  paths: ReadonlySet<string>,
  spa: boolean,
) {
  return (
    new Set(routes).size === routes.length &&
    routes.every((route) => {
      const candidates = draftPathCandidates(route);
      const exact = candidates.find((path) => paths.has(path));
      if (exact) return /\.html?$/i.test(exact);
      return spa && candidates.length > 0 && !/\.[^/]+\/?$/.test(route);
    })
  );
}
