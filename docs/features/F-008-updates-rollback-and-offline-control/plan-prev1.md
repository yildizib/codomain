# F-008 · Updates rollback and offline control

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 2 register](../../TASKS-prev1.md#phase-2) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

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

After an approved second publication, take B offline and then approve rollback to the retained first version. The online address A serves the first version. B stays closed, and its domain, TLS configuration and version history remain. Issue a new approval for a switch, force a failure and verify the previous shared version, bytes, and both hostname states through an independent read. Apply and taking an address offline are tested in both orders. [Issue #33](https://github.com/yildizib/codomain/issues/33)

## Architecture and sequencing

Preserve per-address availability when changing the site's live version. [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

The Architect and Product Owner agreed to retain the existing approved publish flow for later uploads and reuse the dashboard approval and preview flow for rollback. The approval binds the action, exact retained version and artifact, and affected hostnames. An intervening switch with the same host set follows the existing serial apply behavior after binding, expiry and permission checks. Taking one publication offline is an explicit dashboard action for its verified owner.

Record a safe owner-visible outcome for a definitive failure of a correctly bound approved switch. Verify that an interrupted switch rolls back provisional writes. Retryable infrastructure errors can be retried and preserve the previous committed state. The failure record must distinguish the outcome from successful hostname history. F-008 can be verified and integrated on the F-006 base. [F-007](../F-007-site-status-and-history/plan-prev1.md) then verifies how the dashboard displays the durable failure while the previous version remains live.

The approval, switch and failure contracts are recorded in [ADR-0009](../../architecture/adr/0009-approved-rollback-and-publication-outcomes.md), supplementing [ADR-0007](../../architecture/adr/0007-mcp-upload-and-dashboard-approval.md).
