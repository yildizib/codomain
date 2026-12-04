# F-007 · Site status and history

[Phase 2 register](../../TASKS.md#phase-2) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer monitoring publication. **Delivery owner:** Developer. **Prerequisites:** F-006.

## Outcome

Show available preview and live URLs, shared site history and distinct scan, preview, version and publication outcomes.

## Acceptance

These local criteria contribute to K1, K4–K5 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Read site history and per-host state with account ownership checks. |
| K2 | Expose separate scan, preview, version and publication outcomes from product records. |
| K3 | Display available preview and live URLs and ordered version history in the dashboard. |
| K4 | Check a completed scan before publication and a failed update while the old version remains live. |

## Acceptance scenario

After a successful scan with no publication, the page exposes the available preview. After a failed update it shows the failure and still links to the previous live site.

## Architecture and sequencing

Build alongside F-008 using the shared state model. Use its failed-update case for final integrated evidence. [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)
