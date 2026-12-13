# T-004 · MVP release acceptance

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 5 register](../../TASKS-prev1.md#phase-5) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Product Owner and release team. **Delivery owner:** Product Owner. **Prerequisites:** All other 21 items.

## Outcome

Record the integrated commit, full build, applicable checks, independent Tester results, Reviewer's report with Architect assessment, and the final acceptance decision.

## Acceptance

These local criteria contribute to K1–K15 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Collect the integrated commit, full build and applicable checks from the integration owner. |
| K2 | Reconcile K1 through K15 with independent Tester evidence on that commit. |
| K3 | Obtain the Reviewer report with the Architect's assessment and resolve any blocking findings. |
| K4 | Record the candidate, criterion results, evidence links and justified release decision. |

## Acceptance scenario

Accept only when criterion evidence, full build and independent reports identify the same candidate. A changed commit or open blocking finding keeps release acceptance pending.

## Architecture and sequencing

Keep all independent evidence on the full-build commit and reopen affected items after a change. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)
