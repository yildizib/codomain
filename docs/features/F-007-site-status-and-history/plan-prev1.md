# F-007 · Site status and history

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 2 register](../../TASKS-prev1.md#phase-2) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer monitoring publication. **Delivery owner:** Developer. **Prerequisites:** F-006.

## Outcome

Show available preview and live URLs, shared site history and distinct scan, preview, version and publication outcomes.

## Acceptance

These local criteria contribute to K1, K4–K5 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Read site history and per-host state with account ownership checks. |
| K2 | Expose separate scan, preview, version and publication outcomes from product records. |
| K3 | Display available live URLs and ordered version history. Offer the existing explicit preview action for an eligible artifact and return its preview URL to the active owner. |
| K4 | Check a completed scan before publication and a failed update while the old version remains live. |

## Acceptance scenario

After a successful scan with no publication, the page exposes the available preview. After a failed update it shows the failure and still links to the previous live site.

## Architecture and sequencing

Build alongside F-008 using the shared state model. Use its failed-update case for final integrated evidence. [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

The Product Owner accepted the Architect’s recommendation for an owner-scoped site detail in the existing dashboard. [F-006’s locally accepted code](https://github.com/yildizib/codomain/pull/29) satisfies the implementation dependency. Public HTTPS evidence stays in F-006/T10. The detail reads a consistent snapshot of owned scan outcomes, sealed artifacts, preview state, immutable versions, per-host publication state and available transition history. Numeric IDs break timestamp ties and the current version comes from the site’s selected version reference.

A verified owner with a Ready sealed upload and no live publication can read the status. An active owner can use the existing preview issuance action to obtain the isolated URL. Verified inactive owners retain read access. A verified account requesting another owner’s site gets the same 404 as a missing site. Viewing details leaves publication, approval and preview records unchanged. Live links follow the current serving eligibility rules and rejected publication attempts are excluded from durable history unless the product records them. [ADR-0007](../../architecture/adr/0007-mcp-upload-and-dashboard-approval.md) · [ADR-0008](../../architecture/adr/0008-platform-hostname-certificates.md)

Verify a failed scan on a later upload while the previous selection and live bytes remain available. The affected F-008 failed publication switch remains final integrated evidence for K4. [GitHub issue #32](https://github.com/yildizib/codomain/issues/32)

F-008 is now integrated. Read its definitive outcome and transition records in the same site snapshot. Show publication, rollback and offline events separately from approval decisions. A definitive failure shows its action, time and a safe reason while the selected version and eligible live links reflect the retained state. [ADR-0009](../../architecture/adr/0009-approved-rollback-and-publication-outcomes.md) · [F-008 delivery](https://github.com/yildizib/codomain/pull/35)
