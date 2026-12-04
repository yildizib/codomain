# F-011 · Customer activity history

[Phase 3 register](../../TASKS.md#phase-3) · [MVP criteria](../../PLAN.md#acceptance-criteria) · [Detailed tasks](tasks.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer reviewing account activity. **Delivery owner:** Developer. **Prerequisites:** T-002, F-002, F-008.

## Outcome

Show private customer activity including authenticated MCP connections. Verify transactional state history, retained deletion entries and exclusion of raw tokens, passwords and preview secrets.

## Acceptance

These local criteria contribute to K8 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Agree history retention and capture entity transitions atomically with state changes. |
| K2 | Record authenticated MCP connections and actions with resource, time, source and outcome. |
| K3 | Serve only the account's activity while retaining deletion history and excluding secrets. |
| K4 | Compare two accounts, a deletion and a failed action and inspect history for exposed secrets. |

## Acceptance scenario

A customer sees their own MCP connection and a deleted resource's history. Another customer's identifiers and raw credentials are absent from their view.

## Architecture and sequencing

Earlier features write their own transactional history. Verify actual deletion history with F-009. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

**Open before implementation:** PO confirms activity and state-history retention periods before retention logic.
