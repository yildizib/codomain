# F-008 · Updates rollback and offline control

[Phase 2 register](../../TASKS.md#phase-2) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer managing live sites. **Delivery owner:** Developer. **Prerequisites:** F-006.

## Outcome

Publish a second version and roll back to the first through approval. Verify failed changes preserve live content and taking one address offline preserves the domain, versions and other publications.

## Acceptance

These local criteria contribute to K4, K6, K10 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Implement approved updates and rollback of the shared live version with atomic history. |
| K2 | Deactivate only the selected publication and preserve independent routing state. |
| K3 | Apply failure handling and concurrent transitions across linked online and offline hostnames. |
| K4 | Publish two versions, roll back, force a failure and verify disabled addresses stay offline. |

## Acceptance scenario

With A online and B offline, rollback changes A to the selected version and leaves B closed. A failed switch leaves all online hosts on their previous version.

## Architecture and sequencing

Preserve per-address availability when changing the site's live version. [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)
