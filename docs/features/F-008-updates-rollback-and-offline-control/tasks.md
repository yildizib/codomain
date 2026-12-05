# F-008 · Updates rollback and offline control tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-2)

Parent item: **F-008**. Start after: [F-006](../F-006-approved-publication/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-008/T1 | f008_developer | K1 | F-006 merged source, accepted ADR-0009 | Added approved updates and rollback with atomic history. Existing approval and history records survived migration in the focused suite. Branch `codex/feature/rollback-offline-33`, worktree `.worktrees/f-008`. | Tamamlandı |
| F-008/T2 | f008_developer | K2 | F-008/T1 | Added the owner dashboard action and isolated offline state. Local Caddy HTTPS preserved the online sibling and its selected content. | Tamamlandı |
| F-008/T3 | f008_developer | K3 | F-008/T2 | Focused PostgreSQL cases verified serialization in both orders and expiry after provisional writes with durable failure evidence. | Tamamlandı |
| F-008/T4 | f008_developer | K1–K4 | F-008/T1, F-008/T2, F-008/T3 | Build, lint, format, 26 tests and the Caddy HTTPS run passed. Changed executable line coverage was 218/218. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-008/T6 | f008_reviewer | K1–K4 | F-008/T4 | Review the candidate and include the Architect's assessment of the exact commit. | Sürüyor |
| F-008/T5 | Tester | K1–K4 | F-008/T6 | Verify two versions, approved rollback, offline isolation and switch failure against the independent live and persisted states. | Bekliyor |
| F-008/T8 | Developer | K1–K4 | F-008/T5 | Record mandatory CI for the tested candidate, or why CI is inapplicable. | Bekliyor |
| F-008/T7 | Product Owner | K1–K4 | F-008/T8 | Record the reports, criterion outcomes and acceptance decision for the verified revision. | Bekliyor |
| F-008/T9 | Developer | K1–K4 | F-008/T7 | Integrate the accepted source and record authorized issue and worktree closure. Then unblock F-007/T9. | Bekliyor |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
