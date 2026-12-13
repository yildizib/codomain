# T-002 · Production deployment

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 1 register](../../TASKS-prev1.md#phase-1) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** VPS operator. **Delivery owner:** Developer. **Prerequisites:** T-001.

## Outcome

Deliver the versioned image, Compose services, external volumes, private networks, Caddy ingress and single migration job. Demonstrate clean installation and an update against existing data. A missing production volume or failed migration stops deployment.

## Acceptance

These local criteria contribute to K13–K14 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Build one versioned image with separate Web, MCP and Worker entry points and one migration job. |
| K2 | Provision fixed external volumes, scoped mounts, private networks and Caddy-only ingress. |
| K3 | Implement clean installation and pinned upgrades with readiness, volume checks and migration gating. |
| K4 | Recreate the stack against seeded storage and show a missing volume or failed migration stops rollout. |

## Acceptance scenario

A pinned update finds the existing production volumes and preserves seeded rows and hashes. An absent production volume stops the update before new services start.

## Architecture and sequencing

Prove volume reuse with seeded data here. F-008 and T-006 verify application-level rollback after restart. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

**Open before implementation:** T-001 supplies network, storage and platform TLS contracts.

The [upload and approval contract](../../architecture/adr/0007-mcp-upload-and-dashboard-approval.md) and [platform TLS contract](../../architecture/adr/0008-platform-hostname-certificates.md) govern this delivery.
