import { parse, type DefaultTreeAdapterTypes } from "parse5";
import {
  exactStaticPath,
  normalizePageLink,
  publicPagePath,
} from "../domain/seo-paths.js";
import {
  scoreSeoFindings,
  seoRubric,
  type SeoCriterion,
  type SeoFinding,
  type SeoOutcome,
} from "../domain/seo-score.js";

type Element = DefaultTreeAdapterTypes.Element;
type Node = DefaultTreeAdapterTypes.Node;

function elementsOf(document: Node) {
  const pending = [document];
  const elements = new Map<string, Element[]>();
  while (pending.length) {
    const node = pending.pop();
    if (!node) continue;
    if ("tagName" in node) {
      const matching = elements.get(node.tagName) ?? [];
      matching.push(node);
      elements.set(node.tagName, matching);
    }
    if ("childNodes" in node)
      for (let i = node.childNodes.length - 1; i >= 0; i--) {
        const child = node.childNodes[i];
        if (child) pending.push(child);
      }
  }
  return (tag: string) => elements.get(tag) ?? [];
}

const attribute = (element: Element, name: string) =>
  element.attrs.find((value) => value.name === name)?.value.trim();
const hasText = (element: Element) =>
  element.childNodes.some((node) => "value" in node && node.value.trim());

export function analyzeSeoPage(input: {
  path: string;
  html: string;
  origin: URL;
  manifest: ReadonlySet<string>;
  spa: boolean;
  discovery: "valid" | "missing" | "invalid";
  blockedByRobots?: boolean;
}) {
  const elements = elementsOf(
    parse(input.html, { sourceCodeLocationInfo: true }),
  );
  const signals: SeoFinding[] = [];
  const page = new URL(publicPagePath(input.path), input.origin);
  const add = (
    criterion: SeoCriterion,
    code: string,
    outcome: SeoOutcome,
    reference?: string,
    line?: number,
  ) =>
    signals.push({
      criterion,
      code,
      outcome,
      pointsAtStake:
        outcome === "pass" || outcome === "unevaluated"
          ? 0
          : seoRubric[criterion],
      ...(reference && { reference }),
      ...(line && { line }),
    });
  const check = (
    criterion: SeoCriterion,
    code: string,
    success: boolean,
    outcome: SeoOutcome,
  ) => add(criterion, code, success ? "pass" : outcome);
  const meta = (name: string, key = "name") =>
    elements("meta").some(
      (element) =>
        attribute(element, key)?.toLowerCase() === name &&
        Boolean(attribute(element, "content")),
    );
  check("metadata", "title", elements("title").some(hasText), "high");
  check("metadata", "description", meta("description"), "medium");
  check("headings", "main-heading", elements("h1").length === 1, "medium");
  check(
    "imageAlternatives",
    "image-alternatives",
    elements("img").every((image) => attribute(image, "alt") !== undefined),
    "medium",
  );
  check(
    "canonical",
    "canonical",
    elements("link").some((link) => {
      if (attribute(link, "rel")?.toLowerCase() !== "canonical") return false;
      const href = attribute(link, "href");
      return (
        !!href &&
        /^https?:\/\//i.test(href) &&
        normalizePageLink(href, page) === page.pathname
      );
    }),
    "medium",
  );
  check(
    "socialMetadata",
    "social-metadata",
    ["og:title", "og:description", "og:image"].every((name) =>
      meta(name, "property"),
    ),
    "suggestion",
  );
  const jsonLd = elements("script").filter(
    (script) =>
      attribute(script, "type")?.toLowerCase() === "application/ld+json",
  );
  const validJsonLd =
    jsonLd.length > 0 &&
    jsonLd.every((script) => {
      const source = script.childNodes
        .map((node) => ("value" in node ? node.value : ""))
        .join("");
      try {
        const result: unknown = JSON.parse(source);
        return !!result && typeof result === "object";
      } catch (error) {
        if (error instanceof SyntaxError) return false;
        throw error;
      }
    });
  check(
    "structuredData",
    "structured-data",
    validJsonLd,
    jsonLd.length ? "medium" : "suggestion",
  );

  const references = [
    ...elements("a").map((element) => ({
      element,
      name: "href",
      navigation: true,
    })),
    ...elements("img").map((element) => ({
      element,
      name: "src",
      navigation: false,
    })),
    ...elements("script").map((element) => ({
      element,
      name: "src",
      navigation: false,
    })),
    ...elements("link")
      .filter((element) => attribute(element, "rel") === "stylesheet")
      .map((element) => ({ element, name: "href", navigation: false })),
  ];
  let hasEvaluatedReference = false;
  for (const { element, name, navigation } of references) {
    const reference = attribute(element, name);
    if (!reference || reference.startsWith("#")) continue;
    const path = normalizePageLink(reference, page);
    if (!path) continue;
    if (exactStaticPath(path, input.manifest)) {
      hasEvaluatedReference = true;
    } else if (navigation && input.spa && !/\.[^/]+\/?$/.test(path)) {
      add(
        "internalReferences",
        "spa-route",
        "unevaluated",
        path,
        element.sourceCodeLocation?.startLine,
      );
    } else {
      hasEvaluatedReference = true;
      add(
        "internalReferences",
        "broken-reference",
        navigation ? "high" : "medium",
        path,
        element.sourceCodeLocation?.startLine,
      );
    }
  }
  if (
    hasEvaluatedReference ||
    !signals.some(({ criterion }) => criterion === "internalReferences")
  )
    add("internalReferences", "static-references", "pass");
  check(
    "mobile",
    "viewport",
    elements("meta").some(
      (element) =>
        attribute(element, "name")?.toLowerCase() === "viewport" &&
        /\bwidth\s*=\s*device-width\b/i.test(
          attribute(element, "content") ?? "",
        ),
    ),
    "medium",
  );
  check(
    "languageAndEncoding",
    "document-language",
    elements("html").some((element) => Boolean(attribute(element, "lang"))),
    "medium",
  );
  check(
    "languageAndEncoding",
    "encoding",
    elements("meta").some(
      (element) => attribute(element, "charset")?.toLowerCase() === "utf-8",
    ),
    "medium",
  );
  if (input.blockedByRobots) add("discovery", "robots-blocks-root", "critical");
  add(
    "discovery",
    `sitemap-${input.discovery}`,
    input.discovery === "valid"
      ? "pass"
      : input.discovery === "invalid"
        ? "critical"
        : "suggestion",
  );

  return {
    path: page.pathname,
    findings: signals,
    ...scoreSeoFindings(signals),
  };
}
