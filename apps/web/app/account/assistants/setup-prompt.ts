export const clients = {
  codex: "Codex",
  claude: "Claude Code",
  opencode: "OpenCode",
  cursor: "Cursor",
  copilot: "VS Code with GitHub Copilot",
  antigravity: "Antigravity",
} as const;

export type AssistantClient = keyof typeof clients;

const instructions = {
  codex: [
    "Merge into the private Codex user config.toml.",
    "Özel Codex kullanıcı config.toml dosyasına ekle.",
  ],
  claude: [
    "Use Claude Code's local scope for this project; merge into its private configuration.",
    "Bu proje için Claude Code'un yerel kapsamındaki özel yapılandırmayı kullan.",
  ],
  opencode: [
    "Merge into the private OpenCode user configuration under mcp.servers.",
    "Özel OpenCode kullanıcı yapılandırmasındaki mcp.servers bölümüne ekle.",
  ],
  cursor: [
    "Merge into Cursor's private user MCP configuration.",
    "Cursor'un özel kullanıcı MCP yapılandırmasına ekle.",
  ],
  copilot: [
    "Merge into Copilot's private user file $COPILOT_HOME/mcp-config.json, or ~/.copilot/mcp-config.json when COPILOT_HOME is unset, not a workspace file.",
    "Çalışma alanı dosyası yerine Copilot'ın özel kullanıcı dosyasına ekle: $COPILOT_HOME/mcp-config.json; COPILOT_HOME tanımlı değilse ~/.copilot/mcp-config.json.",
  ],
  antigravity: [
    "Merge into Antigravity's private user mcp_config.json.",
    "Antigravity'nin özel kullanıcı mcp_config.json dosyasına ekle.",
  ],
} as const;

function configuration(
  client: AssistantClient,
  url: string,
  secret: string,
): string {
  const headers = { Authorization: `Bearer ${secret}` };
  const http = { type: "http", url, headers };
  switch (client) {
    case "codex":
      return `[mcp_servers.codomain]\nurl = ${JSON.stringify(url)}\nhttp_headers = { Authorization = ${JSON.stringify(headers.Authorization)} }`;
    case "claude":
      return JSON.stringify({ mcpServers: { codomain: http } }, null, 2);
    case "opencode":
      return JSON.stringify(
        {
          mcp: {
            servers: {
              codomain: { type: "remote", url, oauth: false, headers },
            },
          },
        },
        null,
        2,
      );
    case "cursor":
      return JSON.stringify(
        { mcpServers: { codomain: { url, headers } } },
        null,
        2,
      );
    case "copilot":
      return JSON.stringify(
        { mcpServers: { codomain: { ...http, tools: ["*"] } } },
        null,
        2,
      );
    case "antigravity":
      return JSON.stringify(
        { mcpServers: { codomain: { serverUrl: url, headers } } },
        null,
        2,
      );
  }
}

export function renderSetupPrompt(
  client: AssistantClient,
  language: "en" | "tr",
  url: string,
  secret: string,
) {
  const config = configuration(client, url, secret);
  const directive = instructions[client][language === "en" ? 0 : 1];
  const title = clients[client];
  const guide = new URL("/mcp.md", url).href;
  if (language === "tr") {
    return `${title} ile Codomain'e bağlan. ${directive} Mevcut ayarları koru, gerekirse izin iste ve anahtarı yanıta, günlüklere veya sürüm kontrolüne yazma. Anahtar bu sohbetin geçmişinde kalabilir.\n\n${config}\n\nBu biçim sürümünde geçerli değilse güncel resmi belgene göre uyarla. HTTPS Streamable HTTP bağlantısını başlat, Codomain araçlarını keşfet ve sites_list ile sitelerimi listele. Örnek: sites_list aracına {"name":"Atlas"} gönder. Site oluşturmayı yalnızca ben açıkça istediğimde yap; seçtiğim alt alan adını ve yeni bir UUID idempotencyKey kullan. Düzenleme, dosya yükleme, önizleme, yayınlama veya geri dönme işleminden önce ${guide} rehberini oku.`;
  }
  return `Connect ${title} to Codomain. ${directive} Preserve existing settings, request permission where needed, and keep the credential out of replies, logs, and version control. This credential can remain in this conversation's history.\n\n${config}\n\nIf your version does not accept this format, adapt it using your current official documentation. Initialize the HTTPS Streamable HTTP connection, discover Codomain tools, and use sites_list to list my sites. Example: pass {"name":"Atlas"} to sites_list. Create a site only when I explicitly ask; use the subdomain I choose and a fresh UUID idempotencyKey. Before you edit, upload files, preview, publish or roll back, read the guide at ${guide}.`;
}
