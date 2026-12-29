import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { messageAreas, messagesFor, withFallback } from "./messages";

const locales = join(import.meta.dirname, "..", "..", "..", "..", "locales");
const files = (language: string) =>
  readdirSync(join(locales, language)).filter((name) => name.endsWith(".json"));
const read = (language: string, file: string): unknown =>
  JSON.parse(readFileSync(join(locales, language, file), "utf8"));

function flatten(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (typeof value !== "object" || value === null)
    throw new Error(`${prefix} must be a string or an object`);
  return Object.entries(value).reduce<Record<string, string>>(
    (all, [key, child]) => ({
      ...all,
      ...flatten(child, prefix ? `${prefix}.${key}` : key),
    }),
    {},
  );
}

const variables = (text: string) =>
  [...text.matchAll(/\{(\w+)/g)].map(([, name]) => name).sort();

it("ships one message file per area in both languages", () => {
  const expected = [...messageAreas, "errors"].map((area) => `${area}.json`);
  expect(files("en").sort()).toEqual([...expected].sort());
  expect(files("tr").sort()).toEqual([...expected].sort());
});

it.each([...messageAreas, "errors"])(
  "keeps the Turkish and English keys and placeholders of %s identical",
  (area) => {
    const en = flatten(read("en", `${area}.json`));
    const tr = flatten(read("tr", `${area}.json`));
    expect(Object.keys(tr).sort()).toEqual(Object.keys(en).sort());
    for (const [key, text] of Object.entries(en))
      expect(variables(tr[key] ?? ""), key).toEqual(variables(text));
  },
);

it("falls back to English for a key a language does not have", () => {
  expect(
    withFallback(
      { a: "one", nested: { b: "two", c: "three" } },
      { nested: { b: "iki" } },
    ),
  ).toEqual({ a: "one", nested: { b: "iki", c: "three" } });
});

it("gives every area to both languages", () => {
  for (const language of ["en", "tr"] as const)
    expect(Object.keys(messagesFor(language))).toEqual(
      expect.arrayContaining([...messageAreas, "errors"]),
    );
  expect(messagesFor("tr").common).toMatchObject({ language: "Dil" });
});
