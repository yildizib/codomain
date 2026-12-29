# F-025 · T01.02 — Failure and recovery paths

[Main register](../../tasks.md#phase-01--system-architecture-and-technical-design) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #84](https://github.com/yildizib/codomain/issues/84) · `codomain-pmn`

Customers must never lose their last clean draft or live site because a step failed, and operators must be able to restore a server without reviving deleted content. Phase 01 is delivered with [F-024](../F-024-ownership-and-contracts/plan.md) in one documentation PR.

| Criterion    | Required outcome                                                                                                                                  | Evidence owner and stage                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| K1 — T01.02a | Upload, publication, rollback and restore have explicit commit points, one lock order and a defined outcome when a step is interrupted.           | Architect [walkthrough](failure-walkthrough.md); Reviewer verifies the fixed candidate. |
| K2 — T01.02b | Every check that needs running software has an owning task in the register. Departures from the approved design are recorded with their approval. | Developer [runtime checks](runtime-checks.md); Reviewer verifies the fixed candidate.   |

Running the checks belongs to their owning tasks, not to this work.

## Decisions

PO under delegated owner authority, 2026-12-15:

- If the independent security record store is unavailable, revocations, suspensions, password changes and deletions take effect immediately and show as pending protection. Until that protection completes, losing the server could undo them.
- A full restore invalidates all restored draft and preview links. A scoped restore does the same within its scope.
- A scoped restore previews its impact, backs up the current state and then replaces the selected scope. If the result exceeds a limit, it is allowed and shown as overage.
- Only one full restore may be open at a time, because two would compete to replace the same server state. The restore log shows the open one.
- The lock order R1 to R9 in the [walkthrough](failure-walkthrough.md) is accepted as the single order for upload, publication, rollback and restore.

The register gains separate start and acceptance conditions, so that independent work can begin earlier while phases still close in order. The recovery tasks also wait for the account-deletion and restriction work they verify.
