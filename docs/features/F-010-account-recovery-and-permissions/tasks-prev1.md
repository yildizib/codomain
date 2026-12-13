# F-010 · Account recovery and permissions tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-3)

Parent item: **F-010**. Start after: [F-001](../F-001-account-registration/plan-prev1.md), [F-002](../F-002-mcp-credentials/plan-prev1.md), [F-008](../F-008-updates-rollback-and-offline-control/plan-prev1.md), [F-009](../F-009-version-retention/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-010/T0 | f010_mimar | K1–K4 | Parent prerequisites | Product Owner and Architect accepted [ADR-0011](../../architecture/adr/0011-dashboard-password-recovery.md). | Completed |
| F-010/T1 | f010_developer | K1 | F-010/T0 | Enrollment mechanics are in the recovery module. The dashboard offers setup while proof is absent and redirects an already-complete account away from the form. Worktree `.worktrees/f-010`, branch `codex/feature/account-recovery-38`. | Completed |
| F-010/T2 | f010_developer | K2 | F-010/T1 | An expired session denied after lock wait made no hostname or history writes. A fresh session and the existing account-state rules passed. | Completed |
| F-010/T3 | f010_developer | K3 | F-010/T2 | Inactive owned reads and one-host offline passed. The sibling live HTTP endpoint served unchanged bytes. | Completed |
| F-010/T4 | f010_developer | K1–K4 | F-010/T1, F-010/T2, F-010/T3 | Build, lint, format and 32 ordinary tests passed after the scope-limited extraction. Changed executable mapping 315/324. [Developer evidence](teslim-kaydi.md#developer-evidence). | Completed |
| F-010/T6 | f010_reviewer | K1–K4 | F-010/T4 | Reviewer and Architect cleared `29e47c9` against ADR-0011 after validating the module boundary and mailbox ownership. [Acceptance](teslim-kaydi.md#final-acceptance). | Completed |
| F-010/T5 | f010_tester | K1–K4 | F-010/T6 | Independent local SMTP and PG verified exact mailbox, legacy enrollment, single-use/reset rollback and sessions, unchanged denied writes and live sibling bytes on `29e47c9`. [Acceptance](teslim-kaydi.md#final-acceptance). | Completed |
| F-010/T8 | Product Owner | K1–K4 | F-010/T5 | Inapplicable. No tracked application workflow or required develop rule at acceptance. | Completed |
| F-010/T7 | Product Owner | K1–K4 | F-010/T8 | Accepted tested source `29e47c9` after exact review and independent K1–K4 PASS. [Acceptance](teslim-kaydi.md#final-acceptance). | Completed |
| F-010/T9 | f010_developer | K1–K4 | F-010/T7 | Integrate the accepted candidate and record closure and scoped branch/worktree cleanup in [issue #38](https://github.com/yildizib/codomain/issues/38). | Completed · [closure evidence](https://github.com/yildizib/codomain/issues/38#issuecomment-7434451088) |

## Reopened tasks

- F-010/T1, T2, T4 and T6 · On `664d2b1`, review found eligibility-conditioned response delay, eager hashing, verification-mail scope changes and a stale post-lock session predicate. Fixed and independently verified on `29e47c9`.
- F-010/T1, T4 and T6 · On `c90fab6`, review found recovery relied on the normalized login key as the delivery address. Exact SMTP recipient and authenticated legacy enrollment passed on `29e47c9`.
- F-010/T1, T4 and T6 · On `c618e735`, Architect required moving enrollment into recovery and hiding setup after proof. Reviewer and Architect confirmed both on `29e47c9`. [Acceptance](teslim-kaydi.md#final-acceptance).
