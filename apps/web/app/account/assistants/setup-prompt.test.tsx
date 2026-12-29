import { expect, it } from "vitest";
import { renderSetupPrompt } from "./setup-prompt";

const url = "https://panel.example.test:8443/mcp";
const key = `cdm_${"a".repeat(43)}`;

it("labels the complete connection details in both languages", () => {
  const details = {
    en: ["Name: codomain", "Transport: Streamable HTTP", `URL: ${url}`],
    tr: ["Ad: codomain", "Bağlantı türü: Streamable HTTP", `Adres: ${url}`],
  };
  const header = {
    en: `Header: Authorization: Bearer ${key}`,
    tr: `Başlık: Authorization: Bearer ${key}`,
  };
  for (const language of ["en", "tr"] as const) {
    const [, block] = renderSetupPrompt(language, url, key).split("\n\n");
    expect(block?.split("\n").slice(1)).toEqual([
      ...details[language],
      header[language],
    ]);
  }
});

it("asks for private user configuration, no OAuth, and a hidden key in both languages", () => {
  const [en, tr] = (["en", "tr"] as const).map((language) =>
    renderSetupPrompt(language, url, key),
  );
  expect(en).toContain("current official documentation");
  expect(en).toContain("OAuth");
  expect(en).toContain("remain in this conversation's history");
  expect(tr).toContain("güncel resmi belge");
  expect(tr).toContain("OAuth");
  expect(tr).toContain("bu sohbetin geçmişinde kalabilir");
});

it("keeps the verification text and shows the key once", () => {
  for (const language of ["en", "tr"] as const) {
    const prompt = renderSetupPrompt(language, url, key);
    expect(prompt).toContain("sites_list");
    expect(prompt).toContain('{"name":"Atlas"}');
    expect(prompt).toContain("idempotencyKey");
    expect(prompt.split(key)).toHaveLength(2);
  }
});

it("links the guide on the origin of the endpoint", () => {
  for (const language of ["en", "tr"] as const) {
    expect(renderSetupPrompt(language, url, "secret")).toContain(
      "https://panel.example.test:8443/mcp.md",
    );
  }
});

it("names no assistant product", () => {
  for (const language of ["en", "tr"] as const) {
    expect(renderSetupPrompt(language, url, key)).not.toMatch(
      /codex|claude|opencode|cursor|copilot|antigravity|gemini|vs ?code/i,
    );
  }
});
