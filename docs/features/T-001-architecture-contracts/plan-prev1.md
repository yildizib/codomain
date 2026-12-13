# T-001 · Architecture contracts

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 1 register](../../TASKS-prev1.md#phase-1) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Architect and delivery teams. **Delivery owner:** Architect. **Prerequisites:** —.

## Outcome

Record the NestJS, TypeORM, PostgreSQL and Caddy decisions. Define site and hostname boundaries, MCP approval and upload contracts, storage ownership, service access and platform TLS. Resolve channel permissions against the product brief.

## Acceptance

These local criteria contribute to K1–K3, K10–K11, K13–K15 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Map the three NestJS processes, shared TypeORM schema, Caddy ingress and persistent volumes. |
| K2 | Define hostname membership, site-wide versions, per-host availability and history transactions. |
| K3 | Resolve upload transport, approval binding and platform TLS with the PO and record the ADRs. |
| K4 | Walk one successful upload and one changed-content approval through the contracts. |

## Acceptance scenario

A client can confirm the exact sealed upload for its site. A request changing the artifact or target after confirmation must require fresh approval.

## Architecture and sequencing

Settle shared identities, trust boundaries and persistence order before delegating component work. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

On 2026-12-04 the Product Owner selected MCP-initiated authenticated HTTPS file transfer and Caddy-managed per-host certificates for eligible platform names. The customer confirmed that Codex opens the dashboard, where the signed-in owner explicitly approves the reviewed artifact, action and target. Client automation cannot supply this approval. See [ADR-0007](../../architecture/adr/0007-mcp-upload-and-dashboard-approval.md) and [ADR-0008](../../architecture/adr/0008-platform-hostname-certificates.md).
