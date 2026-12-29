export function renderSetupPrompt(
  language: "en" | "tr",
  url: string,
  secret: string,
) {
  const guide = new URL("/mcp.md", url).href;
  if (language === "tr") {
    return `Codomain'in MCP sunucusuna bağlan.\n\nBağlantı bilgileri:\nAd: codomain\nBağlantı türü: Streamable HTTP\nAdres: ${url}\nBaşlık: Authorization: Bearer ${secret}\n\nBunu, güncel resmi belgendeki biçimle kendi özel kullanıcı yapılandırmana ekle. Mevcut ayarları koru, gerekirse izin iste, OAuth kullanma ve anahtarı yanıta, günlüklere veya sürüm kontrolüne yazma. Anahtar bu sohbetin geçmişinde kalabilir.\n\nHTTPS Streamable HTTP bağlantısını başlat, Codomain araçlarını keşfet ve sites_list ile sitelerimi listele. Örnek: sites_list aracına {"name":"Atlas"} gönder. Site oluşturmayı yalnızca ben açıkça istediğimde yap; seçtiğim alt alan adını ve yeni bir UUID idempotencyKey kullan. Düzenleme, dosya yükleme, önizleme, yayınlama veya geri dönme işleminden önce ${guide} rehberini oku.`;
  }
  return `Connect to Codomain's MCP server.\n\nConnection details:\nName: codomain\nTransport: Streamable HTTP\nURL: ${url}\nHeader: Authorization: Bearer ${secret}\n\nAdd this to your own private user configuration, in the format your current official documentation gives. Preserve existing settings, request permission where needed, do not use OAuth, and keep the key out of replies, logs, and version control. The key can remain in this conversation's history.\n\nInitialize the HTTPS Streamable HTTP connection, discover Codomain tools, and use sites_list to list my sites. Example: pass {"name":"Atlas"} to sites_list. Create a site only when I explicitly ask; use the subdomain I choose and a fresh UUID idempotencyKey. Before you edit, upload files, preview, publish or roll back, read the guide at ${guide}.`;
}
