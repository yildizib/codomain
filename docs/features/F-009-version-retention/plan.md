# F-009 · Version retention

[Phase 2 register](../../TASKS.md#phase-2) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer managing stored versions. **Delivery owner:** Developer. **Prerequisites:** F-007, F-008.

## Outcome

Deliver dashboard and MCP version listing and deletion. Exercise site-wide retention at the 50-version boundary and the agreed protection for live content.

## Acceptance

These local criteria contribute to K5 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Resolve counting and deletion of older live versions with the PO. |
| K2 | Deliver account-scoped listing and deletion in both dashboard and MCP. |
| K3 | Apply site-wide pruning and protect referenced content during publication or rollback. |
| K4 | Exercise the 50-to-51 boundary and deletion of a selected live version under the approved rule. |

## Acceptance scenario

Two domains sharing one site see one version history. At version 51, pruning follows the approved counting rule and an older live publication remains readable.

## Architecture and sequencing

Coordinate pruning with publication and rollback so referenced content stays readable. [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

**Open before implementation:** PO defines counting and manual deletion for older live versions before pruning is implemented.
