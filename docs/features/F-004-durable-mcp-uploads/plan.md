# F-004 · Durable MCP uploads

[Phase 1 register](../../TASKS.md#phase-1) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Assistant uploading a site. **Delivery owner:** Developer. **Prerequisites:** F-002, F-003.

## Outcome

Persist files in private quarantine before acceptance. Commit operation and processing job together. Exercise identical retry, conflicting retry and restart with an accepted upload pending.

## Acceptance

These local criteria contribute to K3, K13 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Authorize the target site and persist transferred bytes in private quarantine. |
| K2 | Finalize a durable upload and insert its operation and Worker job together. |
| K3 | Handle repeated and conflicting request keys including retry on another instance. |
| K4 | Restart with accepted work pending and verify one operation, one job and matching bytes. |

## Acceptance scenario

Repeating an accepted upload with the original key and identical input returns the original operation. Changed input conflicts. Unfinished file persistence leaves no accepted job.

## Architecture and sequencing

Persist byte content before acceptance and commit operation identity with its queue entry for cross-instance retries. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md)
