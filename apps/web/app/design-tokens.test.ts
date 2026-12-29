import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const wireframe = readFileSync(
  join(root, "docs/design/wireframes/Main.dc.html"),
  "utf8",
);
const stylesheet = readFileSync(
  join(import.meta.dirname, "globals.css"),
  "utf8",
);

/** Same value, whatever the spacing, case or leading zeros. */
const normalize = (value: string) =>
  value
    .replace(/\s*,\s*/g, ",")
    .replace(/\s+/g, " ")
    .replace(/(\D)0\./g, "$1.")
    .toLowerCase();

function tokens(declarations: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [, name, value] of declarations.matchAll(
    /(--(?:bg|sf|ink|mut|ln|ln2|pr|prh|on|soft|dg|dgs|sh)):\s*([^;}]+?)\s*(?:;|$|\})/g,
  ))
    if (name && value) found[name] = normalize(value);
  return found;
}

function block(source: string, opening: RegExp): string {
  const start = source.search(opening);
  if (start < 0) throw new Error(`Missing block ${opening.source}`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}" && --depth === 0)
      return source.slice(open + 1, index);
  }
  throw new Error("Unclosed block");
}

const light = tokens(block(wireframe, /\.app\{--bg/));
const dark = tokens(block(wireframe, /\.app\[data-theme=koyu\]\{/));

it("reads the design tokens it compares with", () => {
  expect(Object.keys(light)).toHaveLength(13);
  expect(Object.keys(dark)).toHaveLength(13);
});

it("defines the light tokens exactly as designed", () => {
  expect(tokens(block(stylesheet, /:root\s*\{/))).toEqual(light);
});

it("defines the dark tokens exactly as designed for the saved choice", () => {
  expect(
    tokens(block(stylesheet, /:root\[data-appearance="dark"\]\s*\{/)),
  ).toEqual({ ...light, ...dark });
});

it("follows the system for dark unless light was chosen", () => {
  const system = block(
    stylesheet,
    /@media \(prefers-color-scheme: dark\)\s*\{/,
  );
  expect(system).toContain(':root:not([data-appearance="light"])');
  expect(tokens(block(system, /:root:not/))).toEqual({ ...light, ...dark });
});

it("uses the designed layout breakpoint, radii and focus style", () => {
  expect(stylesheet).toContain("--breakpoint-desk: 861px");
  expect(stylesheet).toContain("--radius-control: 10px");
  expect(stylesheet).toContain("--radius-card: 16px");
  expect(stylesheet).toContain("--radius-panel: 20px");
  expect(stylesheet).toMatch(
    /:focus-visible\s*\{\s*outline: 2px solid var\(--pr\);\s*outline-offset: 2px;/,
  );
});

it("self-hosts a font that covers the Turkish letters", () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      "..",
      "node_modules/@fontsource-variable/instrument-sans/index.css",
    ),
    "utf8",
  );
  const ranges = [...css.matchAll(/unicode-range:\s*([^;]+);/g)].flatMap(
    ([, list]) =>
      (list ?? "").split(",").map((part) => {
        const [start = "", end = start] = part
          .trim()
          .replace(/U\+/g, "")
          .split("-");
        return [parseInt(start, 16), parseInt(end, 16)] as const;
      }),
  );
  for (const letter of "çÇğĞıİöÖşŞüÜâÂîÎûÛ") {
    const code = letter.codePointAt(0) ?? 0;
    expect(
      ranges.some(([start, end]) => code >= start && code <= end),
      letter,
    ).toBe(true);
  }
  expect(stylesheet).not.toMatch(/https?:\/\//);
});
