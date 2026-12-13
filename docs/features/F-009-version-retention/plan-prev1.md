# F-009 · Version retention

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 2 register](../../TASKS-prev1.md#phase-2) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer managing stored versions. **Delivery owner:** Developer. **Prerequisites:** F-007, F-008.

## Outcome

Deliver dashboard and MCP version listing and deletion. Exercise site-wide retention at the 50-version boundary and the agreed protection for live content.

## Acceptance

These local criteria contribute to K5 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Count the newest 50 retained versions per site and protect the selected version and valid unresolved rollback targets. |
| K2 | Let an active owner list and delete eligible versions in the dashboard and MCP. Keep verified inactive owner access read-only in the dashboard. Deny cross-account access. |
| K3 | Prune eligible older versions atomically with successful publication and rollback. Preserve live and preview bytes, immutable history, and already-applied approval results. |
| K4 | Verify the 50-to-51 boundary, linked hostname history, selected and rollback-target pin protection, and unchanged live bytes after a refusal or interrupted transition. |

## Acceptance scenario

Two domains sharing one site see one version history. At version 51, the oldest eligible version leaves the available list. An older selected or protected rollback target can temporarily take the count above 50. Taking every hostname offline preserves its selected version and the deletion guard. When a pin ends, the next successful retention-affecting action can prune its former target if it falls outside the newest 50. An owner deletion and a competing rollback must serialize so the retained version used by an active approval stays available. A repeat of a successful deletion preserves its original removal record.

## Architecture and sequencing

The Architect recommended a per-site ordering by creation time and numeric version ID. The Product Owner accepted retaining the newest 50 available versions plus the selected version and unexpired Pending or Approved rollback targets that have no terminal failure. Explicit deletion removes only an eligible unselected and unpinned version. Use the existing account and site write serialization. A version removal records its time and actor or retention source atomically, preserving immutable version IDs for history and retries of consumed approvals.

Pruning runs during successful publication, rollback or eligible manual removal. The next such action re-evaluates expired or resolved pins. The approval flow continues to work with the exact retained version and originating upload operation from the version list. Existing eligible previews and other references retain access to their artifact bytes. An unavailable version cannot receive a new rollback approval.

[ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md) · [ADR-0009](../../architecture/adr/0009-approved-rollback-and-publication-outcomes.md) · [ADR-0010](../../architecture/adr/0010-site-version-retention.md) · [Issue #36](https://github.com/yildizib/codomain/issues/36)
