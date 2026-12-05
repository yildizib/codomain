# F-010 · Account recovery and permissions tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-3)

Parent item: **F-010**. Start after: [F-001](../F-001-account-registration/plan.md), [F-002](../F-002-mcp-credentials/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md), [F-009](../F-009-version-retention/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-010/T0 | f010_mimar | K1–K4 | Parent prerequisites | Product Owner and Architect accepted [ADR-0011](../../architecture/adr/0011-dashboard-password-recovery.md). | Tamamlandı |
| F-010/T1 | f010_developer | K1 | F-010/T0 | Enrollment mechanics are in the recovery module. The dashboard offers setup while proof is absent and redirects an already-complete account away from the form. Worktree `.worktrees/f-010`, branch `codex/feature/account-recovery-38`. | Tamamlandı |
| F-010/T2 | f010_developer | K2 | F-010/T1 | An expired session denied after lock wait made no hostname or history writes. A fresh session and the existing account-state rules passed. | Tamamlandı |
| F-010/T3 | f010_developer | K3 | F-010/T2 | Inactive owned reads and one-host offline passed. The sibling live HTTP endpoint served unchanged bytes. | Tamamlandı |
| F-010/T4 | f010_developer | K1–K4 | F-010/T1, F-010/T2, F-010/T3 | Build, lint, format and 32 ordinary tests passed after the scope-limited extraction. Changed executable mapping 315/324. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-010/T6 | f010_reviewer | K1–K4 | F-010/T4 | Re-review recovery module placement and exact candidate with the Architect. | Sürüyor |
| F-010/T5 | Tester | K1–K4 | F-010/T6 | Independently verify the SMTP, credentials, authorized account states and persisted publication behavior. | Bekliyor |
| F-010/T8 | Developer | K1–K4 | F-010/T5 | Verify applicable mandatory CI or record why CI does not apply. | Bekliyor |
| F-010/T7 | Product Owner | K1–K4 | F-010/T8 | Decide acceptance against the exact tested revision and preserve the reports. | Bekliyor |
| F-010/T9 | Developer | K1–K4 | F-010/T7 | Integrate the accepted candidate, close [issue #38](https://github.com/yildizib/codomain/issues/38) and record scoped branch and worktree cleanup. | Bekliyor |

## Reopened tasks

- F-010/T1, T2, T4 and T6 · On `664d2b1`, Reviewer and Architect found eligibility-conditioned response delay, eager password hashing, global verification-mail timeout changes and a post-lock session expiry predicate using transaction-start time. The focused isolation and fresh expiry regressions passed Developer verification. Re-review is in progress.
- F-010/T1, T4 and T6 · On `c90fab6`, re-review confirmed the first corrections. Architect found that recovery used the normalized login key while signup proved the originally spelled SMTP mailbox. Corrected Developer tests preserved exact SMTP recipients and verified authenticated legacy enrollment. Re-review is in progress.
- F-010/T1, T4 and T6 · On `c618e735`, Architect closed the verified-recipient blocker. The enrollment workflow still lived in the HTTP controller and the setup link remained visible after proof. The Developer moved it into recovery and verified setup visibility and redirect behavior. Re-review is in progress.
