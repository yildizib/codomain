# F-004 · Durable MCP uploads

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 1 register](../../TASKS-prev1.md#phase-1) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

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

On 2026-12-04 the Architect and Product Owner accepted the [MCP transfer contract](../../architecture/adr/0007-mcp-upload-and-dashboard-approval.md). Start and finalize through MCP. Transfer bytes over authenticated HTTPS using server-generated upload and slot identifiers. A currently valid credential belonging to the same active owner can resume an upload. Recheck authorization before committing slot readiness. Compare canonical site and manifest input for a given account and request key. Commit one accepted operation and its pending job only after durable immutable file storage. Verify incomplete transfers and failed finalization do not produce a job. For the client integration, use an actual Codex MCP connection through Caddy and record whether HTTPS termination used a local or public CA.
