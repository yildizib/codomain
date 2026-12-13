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

[Active product plan](docs/PLAN.md) · [Active tasks](docs/TASKS.md) · [Previous plan](docs/PLAN-prev1.md)

The revised rollout uses Let’s Encrypt HTTPS for the exact dashboard and MCP host
`codomain.ibrahimyildiz.dev`. Customer live, draft and preview addresses on its
subdomains use HTTP. See the active plan for readiness and acceptance status.
The deployment instructions below describe the existing profiles.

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

## Deployment

Build the image from this checkout and push it to a registry; set `APP_IMAGE`
to its immutable `repository@sha256:...` digest. Provision the four external
Docker volumes `codomain_postgres`, `codomain_quarantine`, `codomain_content`,
and `codomain_caddy_data` once, separately from Compose. Never recreate them
for an update. Before the first deployment, provision the quarantine and
content volume roots as writable by the image user (UID 1000); the deployment
checks access without changing existing ownership. Configure the variables required by `deploy/compose.yml` in the
operator environment; use an HTTPS `PUBLIC_ORIGIN` matching `SERVICE_HOST`, a
URL-encoded PostgreSQL password in `DATABASE_URL`, and the same password in
`POSTGRES_PASSWORD`. Supply real policies and SMTP configuration. Run
`deploy/deploy.sh` from that environment. It checks all volumes and the digest,
waits for PostgreSQL and runs migrations before starting application services.
A failed migration stops the rollout; database migrations are not rolled back
by reverting the image, so take and verify a compatible backup first.

Only Caddy publishes ports. Caddy stores certificates on its external volume.
The private permission listener gates on-demand certificates for active platform
hostnames; an allocated hostname returns 404 until a version is published. MCP supports
credentials, subdomain allocation and durable uploads. The Worker validates and
scans uploads, seals clean artifacts, and the dashboard can issue revocable previews.
The existing pilot uses explicit dashboard approval before publication. The fixed 172.29.18.0/24 ingress subnet must not overlap another
Docker network. Keep service and platform DNS and public ports pointed at the
server for ACME validation.

Platform subdomain allocation requires a lowercase `PLATFORM_BASE_DOMAIN`
(e.g. `sites.example.com`) and `SERVICE_HOST`; both Web and MCP must receive
identical values. `PLATFORM_RESERVED_LABELS` optionally lists additional
comma-separated labels; the service hostname and built-in reserved labels cannot
be allocated. Configure public DNS for platform names and preserve Caddy's
certificate volume. Caddy requests certificates on demand only after the private
permission listener verifies an active platform hostname. Newly allocated names return 404 until their first publication.

For MCP uploads, `PUBLIC_ORIGIN` is the externally reachable HTTPS origin and
`QUARANTINE_ROOT` is the pre-provisioned private, durable directory shared by
MCP instances. Compose sets the latter to `/srv/quarantine`. Upload start and
finalize use MCP; transfer URLs require the same account's active bearer token
and accept the file bytes in a PUT request. A manifest accepts 1–1000 unique
relative paths, each up to 512 MiB, with lowercase SHA-256 and exact byte size.
The request key is 1–128 ASCII letters, digits, `.`, `_`, `:` or `-`. No upload
is accepted until every file is durable and the operation and job commit.

By default, preview deployment requires `PREVIEW_BASE_DOMAIN` on a separate
registrable domain from both the service and platform domains. Each preview
receives its own hostname and expires after `PREVIEW_TTL_SECONDS` (default
3600). Caddy and the
private permission listener must be reachable as configured; preview hosts need
DNS and certificate validation. Worker Compose waits for healthy ClamAV and uses
`deploy/clamd.conf` to treat encrypted and limit-exceeding content as scan failures.
A scan failure leaves the operation failed with no preview.

### Opt-in static platform preview

This pilot is disabled by default. Before activation, verify the current image,
all allocated hostnames, selected customer certificates, persistent volumes,
and a tested rollback. Fence old allocators: they must not run concurrently
after the `pv-<32 lowercase hex>` namespace is reserved. Preserve the existing
database and certificate data; never reassign an allocated name to the pilot.

Set `CADDYFILE=Caddyfile.static-pilot`, `STATIC_PLATFORM_PREVIEW=true`, and set
`SERVICE_HOST`, `PLATFORM_BASE_DOMAIN`, and `PREVIEW_BASE_DOMAIN` to the same
lowercase dashboard hostname. Set `PUBLIC_ORIGIN` to its exact HTTPS origin.
Compose passes the profile to both Web and MCP. Set
`PREVIEW_LEGACY_BASE_DOMAIN` to the actual former separate preview base while
old previews remain valid; verify this value from the prior deployment, as it
cannot be inferred from preview records. Set `PLATFORM_LEGACY_BASE_DOMAINS` to
the comma-separated former platform bases that still have allocations. Retain
their DNS and ingress routing. Web checks both database allocations and the
actual selected certificate bundles; a collision or unsafe/unreadable material
blocks startup. Active legacy previews also require a configured legacy base.
Resolve conflicts without changing customer names.

Pilot deployment stops this Compose project's Caddy before changing application
state, causing an ingress interruption. Every Caddy start or restart requests a
fresh, fail-closed private Web preflight before loading the selected directory;
Web also checks it at startup and before application-driven Caddy reloads.
Keep the selected volume private to the authorized application and operator;
do not modify it out of band while ingress is running or between preflight and
load. Fence other ingress instances and older allocators during the transition.

The pilot Caddyfile uses Let's Encrypt as the only automatic issuer for the
exact dashboard and privately authorized active platform/preview hostnames; it
does not use DNS credentials or automatically issue for customer hostnames.
Customer certificates continue to load from the existing selected-material
directory. The Caddy data volume must persist. For public issuance and renewal,
confirm authoritative DNS and CAA, all advertised address paths, public ports
80 and 443, and outbound ACME connectivity. Each new preview can consume an
issuance slot; stop and reassess the issuer limits before increasing pilot use.
Local validation is not proof of public issuance or renewal.

To avoid leaking preview capabilities in either access or error request logs,
the pilot Caddyfile discards Caddy's default runtime log and does not enable
access logging. Startup messages may appear before the configuration loads.
This removes Caddy error and ACME diagnostics; arrange independent availability monitoring without
recording capability URLs, and do not enable another request logger for this
profile. Other proxies and external telemetry must likewise omit request paths.

Rollback is an operator-controlled, coordinated change: first stop issuing
pilot previews and disable pilot ingress, then restore the prior Caddyfile,
image and environment together. Keep the additive migration, PostgreSQL,
sealed content, selected customer material, and Caddy data in place. Restore
previous preview and platform bases and their routing; do not reinterpret pilot
URLs under the former preview domain. Confirm old allocations and customer TLS
still serve before reopening traffic. Do not downgrade the database or delete
volumes as part of this rollback.
