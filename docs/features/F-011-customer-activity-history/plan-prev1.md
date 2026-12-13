# F-011 · Customer activity history

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 3 register](../../TASKS-prev1.md#phase-3) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer reviewing account activity. **Delivery owner:** Developer. **Prerequisites:** T-002, F-002, F-008.

## Outcome

Show private customer activity including authenticated MCP connections. Verify transactional state history, retained deletion entries and exclusion of raw tokens, passwords and preview secrets.

## Acceptance

These local criteria contribute to K8 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Preserve existing state and activity rows. Show authoritative state transitions committed with entity changes, including retained version removals and durable failures. |
| K2 | Record authenticated MCP connections and known dashboard, MCP and upload action outcomes with time, source and safe owned resources. Avoid duplicating a committed transition as an observed success. |
| K3 | Serve a paged, account-private activity view to verified active and inactive customers. Display only allowlisted activity fields and preserve deletion history. |
| K4 | Verify two-account isolation, prior rows, actual deletion, a failed action without state changes, paging and absence of raw credentials, passwords, preview capabilities and foreign resource identifiers. |

## Acceptance scenario

A customer sees their authenticated MCP connection and an actual removed version from F-009. Repeating removal preserves a single state transition. A denied attempt against an unavailable resource appears only to the authenticated requester with its resource omitted. A failed transactional write leaves state and authoritative history consistent. An inactive owner can still read their own history. A cursor from another account cannot change the owner filter.

## Architecture and sequencing

The Architect recommended a typed projection of existing transactional state history with a small observation stream for authenticated activity outside those transitions. The Product Owner approved that design. State changes and their authoritative events commit together. A completed read, known refusal or otherwise unrecorded action can contribute a safe observation without changing the domain action's result. Successful sign-in and successful recovery changes use fixed transaction-owned labels. Unauthenticated requests and ordinary dashboard navigation produce no activity events.

Scope every feed branch to the signed-in account before paging. Legacy denied MCP rows project no resource identifier. Use stable keyset ordering and allowlisted output, preserving older entries and version removals. Page size controls display. This delivery retains history without automatic expiry. Before implementing automatic deletion, define the storage retention periods explicitly. Roll out the additive migration before the new Web and MCP processes.

[ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md) · [ADR-0012](../../architecture/adr/0012-account-private-activity-history.md) · [Issue #40](https://github.com/yildizib/codomain/issues/40)
