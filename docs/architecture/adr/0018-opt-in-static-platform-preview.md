# ADR 0018: Opt-in static preview under the platform domain

**Status:** Accepted

## Context

[Issue #72](https://github.com/yildizib/codomain/issues/72) adds a small pilot for reviewing and publishing sealed HTML and CSS under the Codomain platform domain. The dashboard, preview and live publication have distinct origins but share a registrable domain. SameSite cookies alone do not isolate sibling origins. The pilot must preserve existing allocations, the default separate-domain preview mode, and working custom-domain onboarding and customer-supplied HTTPS.

## Options considered

- Keep preview on a separate registrable domain. This remains the default and preserves its existing isolation and behavior, but does not provide the approved pilot URLs.
- Opt in to a static preview and publication profile with exact-name certificates. This uses the existing Caddy ingress and avoids a DNS API credential. It consumes an issuance slot for each new preview hostname that needs a certificate.
- Use a Let's Encrypt wildcard certificate. This could reduce issuance churn but requires DNS-01 and an authorized DNS integration. It would still require individual hostname routing and authorization checks. Reconsider this option before expanding beyond the exact-name issuance budget.

## Decision

### Hostnames and publication

| Surface | Pilot hostname | Routing |
| --- | --- | --- |
| Dashboard and MCP | `codomain.ibrahimyildiz.dev` | Match the exact host explicitly and retain the existing dashboard and MCP routes. |
| Protected preview | `pv-<random>.codomain.ibrahimyildiz.dev` | Reserve `pv-` followed by exactly 32 lowercase hexadecimal characters in the platform namespace. Route those exact one-label names to the private preview listener. |
| Platform publication | `<site>.codomain.ibrahimyildiz.dev` | Route allocated one-label live hostnames to the private live listener. Customer hostnames continue to use that listener under their existing rules. |

Use the same normalized hostname contract for routing, allocation and certificate eligibility. Preserve strict SNI/Host matching. Reserve valid preview labels on every new platform allocation path, and check existing allocations and selected certificate material for collisions before enabling the pilot. A conflict blocks activation; existing hostnames are neither reassigned nor shadowed. Retain routing and certificate eligibility for any existing platform base that still serves allocated names. Do not reinterpret previously issued preview URLs under a different base.

For a new publication, use the dashboard-selected label through the existing allocator before requesting approval. With no selected label, retain existing default allocation behavior. A failed allocation does not silently substitute a different label. Keep [ADR 0002](0002-site-versions-and-hostname-state.md), [ADR 0003](0003-durable-uploads-and-reviewed-artifacts.md) and [ADR 0007](0007-mcp-upload-and-dashboard-approval.md) authoritative: the human decision binds the exact sealed artifact, action and hostname set. A changed artifact or target set requires fresh approval; a rejected apply leaves the previous live publication intact.

### Browser and session isolation

Issue protected preview through the authenticated owner flow. Exchange the short-lived, revocable, hostname-bound preview capability for a host-only `Secure`, `HttpOnly` cookie, then redirect to a token-free URL. Check preview authorization for HTML and CSS on every request. Prevent shared caching and keep the capability out of logs and referrers. Keep the dashboard session cookie host-only, retain exact dashboard origin checks for browser mutations, and keep preview and MCP authorization separate from the dashboard's approval action.

Serve only permitted sealed HTML and CSS in the opt-in profile. Apply the same static browser policy to protected preview and new opted-in platform publications: block script execution, form submission, workers, active embeds and cross-origin subresource loads while allowing approved styles to render. Enforce this with serving policy and response headers, preserving sealed HTML and CSS bytes. Existing publications and separate-domain previews retain their behavior.

### Certificate eligibility and customer HTTPS

Extend [ADR 0008](0008-platform-hostname-certificates.md) for the pilot: Caddy manages exact-name certificates using free Let's Encrypt as the sole automatic issuer for the pilot platform names, without a fallback issuer. Configure the dashboard explicitly. The private, fail-closed on-demand permission check admits an exact preview name only for an unexpired, unrevoked preview record and a platform live name only for an Active platform allocation. Unknown or ineligible names cannot trigger issuance. Content authorization is independent of certificate possession: preview requires current capability authorization and live serving requires an Online publication.

Keep the ownership proof and Pending attachment in [ADR 0015](0015-existing-custom-domain-proof-and-pending-attachment.md), and the exact-name customer-supplied certificate validation, private Caddy reload and fresh linked approval in [ADR 0017](0017-custom-certificates-and-linked-publication.md). Customer hostnames do not enter automatic pilot issuance. Demonstrate the existing ownership checks with controlled DNS fixture responses through the normal verification path; do not bypass or relax the production policy. Customer public DNS verification and external provider fulfillment are outside this pilot's acceptance.

## Consequences and verification

- Verify K5–K8 on the same frozen candidate with an isolated browser, PostgreSQL, Caddy and normally trusted fixture certificates, following the [F-006 plan](../../features/F-006-approved-publication/plan-prev1.md#protected-preview-pilot--72) and [quality profile](../../quality-profile.md). Exercise unauthorized preview assets, blocked scripts and forms, route and TLS eligibility, selected/default labels, and separate-domain compatibility. Compare preview and live HTML/CSS against the sealed manifest and verify stale approval leaves the previous live bytes intact. For K8, exercise controlled proof, Pending attachment, installation of a valid matching customer certificate, and trusted HTTPS after fresh approval. Missing or wrong proof and invalid or mismatched certificates must not create eligibility or replace working material; the platform publication must stay available.
- [F-006/T10](../../features/F-006-approved-publication/tasks-prev1.md) separately verifies public DNS and publicly trusted Let's Encrypt HTTPS for all three platform surfaces, routing and authorization from an external client, and preview/live byte equality. Resolve the dashboard explicitly; wildcard DNS can resolve child names without a wildcard certificate. Confirm authoritative answers, reachability on all advertised addresses, CAA where applicable, outbound ACME access, and public TCP 80 to Caddy for HTTP-01 and TCP 443 for HTTPS. Bound new preview hostnames against Let's Encrypt issuance limits. Preserve Caddy's durable ACME account and certificate data; keep challenge prerequisites valid for renewal and record renewal readiness separately from observed renewal. Real customer public DNS and external provider proof remain separately authorized work under [F-016/T10 and #53](https://github.com/yildizib/codomain/issues/53).
- Before public rollout, confirm the authorized VPS, existing workloads, persistent state and a viable rollback. Treat the pinned application image, Caddy configuration and environment as one change. Preserve PostgreSQL, sealed content, ACME state and selected custom certificate material; require backward-compatible migrations or a verified consistent recovery path under [ADR 0004](0004-private-services-and-persistent-deployment.md) and [ADR 0005](0005-consistent-off-vps-recovery.md). Rollback must preserve previously allocated live hostnames.
