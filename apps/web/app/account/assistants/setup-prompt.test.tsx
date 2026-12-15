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
    copilot: { servers: { codomain: http } },
    gemini: { mcpServers: { codomain: { httpUrl: url, headers } } },
    antigravity: { mcpServers: { codomain: { serverUrl: url, headers } } },
  };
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
