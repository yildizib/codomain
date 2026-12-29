import { expect, it } from "vitest";
import { clients, renderSetupPrompt } from "./setup-prompt";

it("renders client-native bearer configuration and read-only connection instructions in both languages", () => {
  const url = "https://panel.example.test/mcp";
  const key = `cdm_${"a".repeat(43)}`;
  const headers = { Authorization: `Bearer ${key}` };
  const http = { type: "http", url, headers };
  const expected = {
    codex: `[mcp_servers.codomain]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${key}" }`,
    claude: { mcpServers: { codomain: http } },
    opencode: {
      mcp: {
        servers: { codomain: { type: "remote", url, oauth: false, headers } },
      },
    },
    cursor: { mcpServers: { codomain: { url, headers } } },
    copilot: { mcpServers: { codomain: { ...http, tools: ["*"] } } },
    antigravity: { mcpServers: { codomain: { serverUrl: url, headers } } },
  };
  expect(Object.keys(clients)).toEqual(Object.keys(expected));
  for (const client of Object.keys(clients) as (keyof typeof clients)[]) {
    for (const language of ["en", "tr"] as const) {
      const prompt = renderSetupPrompt(client, language, url, key);
      const [preamble, config, verification] = prompt.split("\n\n");
      expect(preamble).toContain(clients[client]);
      const shape = expected[client];
      expect(
        typeof shape === "string" ? config : JSON.parse(config ?? ""),
      ).toEqual(shape);
      expect(verification).toContain('{"name":"Atlas"}');
      expect(verification).toContain("sites_list");
      expect(verification).toContain("idempotencyKey");
    }
  }
});

it("directs Copilot to its native user configuration in both languages", () => {
  for (const language of ["en", "tr"] as const) {
    const [preamble] = renderSetupPrompt(
      "copilot",
      language,
      "https://panel.example.test/mcp",
      "secret",
    ).split("\n\n");
    expect(preamble).toContain("$COPILOT_HOME/mcp-config.json");
    expect(preamble).toContain("~/.copilot/mcp-config.json");
  }
});

it("lets the assistant adapt the format and links the guide without the credential", () => {
  for (const client of Object.keys(clients) as (keyof typeof clients)[]) {
    const [en, tr] = (["en", "tr"] as const).map((language) =>
      renderSetupPrompt(
        client,
        language,
        "https://panel.example.test:8443/mcp",
        "secret",
      ),
    );
    expect(en).toContain("adapt it using your current official documentation");
    expect(tr).toContain("güncel resmi belgene göre uyarla");
    for (const prompt of [en, tr]) {
      expect(prompt).toContain("https://panel.example.test:8443/mcp.md");
      expect(prompt?.split("secret")).toHaveLength(2);
    }
  }
});
