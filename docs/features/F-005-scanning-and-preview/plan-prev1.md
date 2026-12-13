# F-005 · Scanning and preview

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 1 register](../../TASKS-prev1.md#phase-1) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer reviewing uploaded files. **Delivery owner:** Developer. **Prerequisites:** F-004.

## Outcome

Validate paths and boundaries and scan every file with ClamAV. Seal clean content in durable storage. Verify blocked, expired and revoked previews and isolation from dashboard credentials.

## Acceptance

These local criteria contribute to K2, K13–K14 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Claim work under a lease and validate paths, boundaries and every ClamAV result. |
| K2 | Persist clean sealed content and its manifest before exposing a preview reference. |
| K3 | Serve a time-limited revocable preview on an isolated origin through Caddy. |
| K4 | Exercise clean, incomplete and failed scans plus expired and revoked preview links. |

## Acceptance scenario

A clean manifest opens a preview on its isolated origin. An incomplete scan, out-of-bound path or revoked preview cannot return site content.

## Architecture and sequencing

Fence Worker completion by lease ownership and record sealed content before publishing a preview reference. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md)

On 2026-12-05 the Architect and Product Owner agreed that lease ownership is separate from scan progress. A stale worker cannot commit a result. Store sealed bytes and the manifest before committing their reference. Authorize every preview asset request on a separate preview origin, with expiry and owner revocation. Local ClamAV and trusted Caddy HTTPS provide feature evidence. Public DNS, public CA issuance and VPS ingress remain Phase 1 exit checks. Site version creation and live publication belong to F-006.
