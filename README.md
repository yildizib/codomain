[Türkçe](#lang-tr) · [English](#lang-en)

# Codomain

<a name="lang-tr"></a>

## Türkçe

> Yapay zekâ asistanınız sitenizi hazırlar. Yayın platformumuz sitenizi yayına alır.

Codomain, kendi yapay zekâ asistanınızla hazırladığınız statik web sitelerini yayımlamak için tasarlanıyor. Asistanınız MCP üzerinden HTML, CSS, JavaScript ve görselleri gönderir. Codomain dosyaları tarar ve size bir önizleme bağlantısı verir. İncelediğiniz sürümü onaylayarak bir alt alan adında yayımlayabilir, gerektiğinde önceki bir sürüme dönebilirsiniz.

<a name="lang-en"></a>

## English

> Your AI assistant builds the website. Our publishing platform puts it live.

Codomain is designed to help you publish static websites built with your own AI assistant. Your assistant submits HTML, CSS, JavaScript, and images through MCP. Codomain scans the files and gives you a preview link. You can approve the version you reviewed, publish it on a subdomain, and restore an earlier version if needed.

[Ürün detayları / Product details](docs/product.md)

## Web registration (local development)

Install with `npm ci`, configure `DATABASE_URL`, `PUBLIC_ORIGIN`,
`TRUSTED_PROXY_IP`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, and the version and
text values `POLICY_TERMS_VERSION`, `POLICY_TERMS_TEXT`,
`POLICY_RULES_VERSION`, `POLICY_RULES_TEXT`, `POLICY_DISCLAIMERS_VERSION`,
`POLICY_DISCLAIMERS_TEXT`. SMTP authentication uses `SMTP_USER` and
`SMTP_PASSWORD`; set `SMTP_SECURE=true` for implicit TLS. Real policy text and
versions are required at startup. `PUBLIC_ORIGIN` must be HTTPS except for
localhost development. Apply migrations with `npm run build && npm run
migration:run`, then use `npm start`.

The server listens on loopback and accepts registration IPs only from the
configured trusted proxy address. The deployment must prevent untrusted local
processes or other hosts from reaching the application socket and configure
Caddy to sanitize incoming forwarded headers. The last forwarded address is
recorded. Do not expose the application port directly. SMTP failures after
commit can be recovered through the password-protected verification resend form.

`npm test` starts an isolated local PostgreSQL instance and an SMTP test server;
it requires `initdb` and `pg_ctl` on PATH and local socket permission.
