# Codomain product brief

Codomain lets customers publish static sites through their own AI assistant. Codex is the first supported MCP client. See the [delivery plan](PLAN.md) and [previous product brief](product-prev1.md).

## Customer and administration

Customers register, accept the current policy versions, verify their email, sign in, and recover access through the dashboard. Active customers can allocate a platform subdomain, manage their sites, and issue, activate, and revoke MCP tokens. The connection page provides copyable Codex instructions. A token is shown only when issued. Every active token authorizes operations on all sites owned by its verified active account, including direct publication. Inactive customers can sign in, read their records, and take a publication offline. Their existing live sites survive account deactivation.

The site page shows draft, deployed preview and live URLs, selected versions, and processing outcomes. Customer histories are private. Super Admin manages account and domain status, recorded usage, and the live subdomain allowance, initially five. State changes are recorded with actor, origin, time, and outcome. Shared quota is enforced under concurrency.

## Drafts, versions, and publication

- MCP discovers the customer's sites and opens a draft, returning its ID and shareable `draft-<draft_id>.<subdomain>` URL. Start from the newest deployed preview, then the live version, then empty. An explicitly selected retained version takes precedence.
- AI adds, replaces, and deletes files in atomic batches. Accepted data enters quarantine and the durable PostgreSQL queue. After validation and a clean ClamAV scan, the draft URL shows the complete batch. Until then it serves the previous clean state if available. Draft edits consume zero retained versions.
- Deploying a clean draft to preview or live creates a version when needed. Preview returns `pr-<preview_id>.<subdomain>`, which stays on the selected version. It is usable by anyone with the link until revoked or the version stops being retained. Draft links are also bearer links and can be revoked. The live URL always uses the allocated subdomain.
- MCP can preview or publish any retained version and can publish an eligible draft directly. Retries or deploying an unchanged retained snapshot reuse the version. A stale draft deploy reports a conflict. The AI can reapply its changes on the latest baseline or explicitly deploy the older draft against the current revision it observed.
- Keep the newest 50 retained versions per site under the existing policy, including older protected live or legacy rollback versions where applicable. Existing manual deletion rules apply. A preview link does not pin a version after removal.
- HTML, CSS, browser JavaScript, images, and fonts work across all site surfaces. Support inline PDF and downloadable DOC, DOCX and ZIP under the shared file validation and scan policy. Serve ZIP as an opaque download. Reject native executables.

## Domain preparation and operation

Customers can verify ownership of an existing custom hostname by DNS and install a matching customer certificate. The UI shows domain, certificate, and availability states separately. The initial release keeps real purchases and custom-host serving enrollment closed while the platform subdomain serves over HTTP. The dashboard and authenticated MCP transfer use HTTPS on `codomain.ibrahimyildiz.dev`, with Let’s Encrypt required for the dashboard.

Dashboard, MCP and Worker run as separate processes under Docker Compose with PostgreSQL, ClamAV and Caddy. Data recovery spans the database, accepted uploads, sealed content, Caddy material, and link state. Upgrade and clean-VPS recovery require independent evidence before release.
