import { draftPathCandidates } from "./draft-delivery.js";

export type RedirectRule = {
  from: string;
  to: string;
  status: 301 | 302;
  preserveQuery: boolean;
};

const discoveryPaths = new Set(["/robots.txt", "/sitemap.xml"]);

function matchingRedirect(path: string, rules: readonly RedirectRule[]) {
  if (discoveryPaths.has(path)) return undefined;
  let wildcard: RedirectRule | undefined;
  for (const rule of rules) {
    if (rule.from === path) return rule;
    if (
      rule.from.endsWith("*") &&
      path.startsWith(rule.from.slice(0, -1)) &&
      (!wildcard || rule.from.length > wildcard.from.length)
    )
      wildcard = rule;
  }
  return wildcard;
}

export function resolveCustomerRoute(input: {
  uri: string;
  manifest: ReadonlySet<string>;
  redirects: readonly RedirectRule[];
  spa: boolean;
  navigation: boolean;
}) {
  const separator = input.uri.indexOf("?");
  const pathname = separator < 0 ? input.uri : input.uri.slice(0, separator);
  const candidates = draftPathCandidates(pathname);
  const first = candidates[0];
  if (!first) return { kind: "missing" } as const;
  const path = `/${pathname.endsWith("/") ? first.slice(0, -"index.html".length) : first}`;
  const redirect = matchingRedirect(path, input.redirects);
  if (redirect) {
    const query =
      redirect.preserveQuery && separator >= 0
        ? input.uri.slice(separator)
        : "";
    return {
      kind: "redirect",
      status: redirect.status,
      location: `${redirect.to}${query}`,
    } as const;
  }
  const exact = candidates.find((file) => input.manifest.has(file));
  if (exact) return { kind: "file", path: exact, status: 200 } as const;
  if (path === "/robots.txt" || path === "/sitemap.xml")
    return { kind: "discovery", path } as const;
  const comparable = candidates.map((file) => file.toLowerCase());
  const directory = `${path.slice(1).replace(/\/$/, "")}/`;
  const caseOnly = [...input.manifest].some(
    (file) =>
      comparable.includes(file.toLowerCase()) ||
      (file.toLowerCase().startsWith(directory.toLowerCase()) &&
        !file.startsWith(directory)),
  );
  if (
    input.spa &&
    input.navigation &&
    !caseOnly &&
    !/\.[^/]+\/?$/.test(path) &&
    input.manifest.has("index.html")
  )
    return { kind: "file", path: "index.html", status: 200 } as const;
  if (input.manifest.has("404.html"))
    return { kind: "file", path: "404.html", status: 404 } as const;
  return { kind: "missing" } as const;
}
