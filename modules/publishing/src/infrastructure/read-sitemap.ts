import { SaxesParser } from "saxes";
import {
  normalizePageLink,
  sitemapRoutesAreValid,
} from "../domain/seo-paths.js";

export function readSitemap(
  xml: string,
  origin: URL,
  manifest: ReadonlySet<string>,
  spa: boolean,
) {
  const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9";
  const parser = new SaxesParser({ xmlns: true });
  const routes: string[] = [];
  const elements: string[] = [];
  let invalid = false;
  let rootSeen = false;
  let location: string | undefined;
  let locations = 0;
  parser.on("error", () => {
    invalid = true;
  });
  parser.on("doctype", () => {
    invalid = true;
  });
  parser.on("opentag", ({ local, uri }) => {
    elements.push(local);
    if (elements.length === 1) {
      rootSeen = true;
      if (local !== "urlset" || uri !== namespace) invalid = true;
    } else if (elements.length === 2 && local === "url") {
      if (uri !== namespace) invalid = true;
      locations = 0;
    } else if (
      elements.length === 3 &&
      elements[1] === "url" &&
      local === "loc"
    ) {
      if (uri !== namespace) invalid = true;
      location = "";
      locations++;
    } else if (location !== undefined) invalid = true;
  });
  parser.on("text", (text) => {
    if (location !== undefined) location += text;
  });
  parser.on("closetag", ({ local }) => {
    if (
      elements.length === 3 &&
      elements[1] === "url" &&
      local === "loc" &&
      location !== undefined
    ) {
      const address = location.trim();
      const path = /^https?:\/\//i.test(address)
        ? normalizePageLink(address, origin)
        : undefined;
      if (path && routes.length < 50_000) routes.push(path);
      else invalid = true;
      location = undefined;
    }
    if (elements.length === 2 && (local !== "url" || locations !== 1))
      invalid = true;
    elements.pop();
  });
  parser.write(xml).close();
  if (
    !rootSeen ||
    invalid ||
    !routes.length ||
    !sitemapRoutesAreValid(routes, manifest, spa)
  )
    return undefined;
  return routes;
}
