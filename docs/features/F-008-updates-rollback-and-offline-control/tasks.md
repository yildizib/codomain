# F-008 · Updates rollback and offline control tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-2)

Parent item: **F-008**. Start after: [F-006](../F-006-approved-publication/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-008/T1 | f008_developer | K1 | F-006 merged source, accepted ADR-0009 | Corrected rollback preserved both the explicitly offline and never-published siblings. Branch `codex/feature/rollback-offline-33`, worktree `.worktrees/f-008`. | Tamamlandı |
| F-008/T2 | f008_developer | K2 | F-008/T1 | Repeat offline, never-published hostname, and site with no selected version left publication history unchanged. | Tamamlandı |
| F-008/T3 | f008_developer | K3 | F-008/T2 | Forced SQL interruption preserved prior state and allowed an identical retry. An MCP retry of a definitive rejection returned the same error and left one failure record. | Tamamlandı |
| F-008/T4 | f008_developer | K1–K4 | F-008/T1, F-008/T2, F-008/T3 | Build, lint, format, 26 ordinary test cases and local HTTPS passed. Reproducible changed executable line coverage was 230/230. [Developer evidence](teslim-kaydi.md#developer-evidence). | Tamamlandı |
| F-008/T6 | f008_reviewer | K1–K4 | F-008/T4 | Re-review the correction with the Architect's assessment of the exact commit. | Sürüyor |
| F-008/T5 | Tester | K1–K4 | F-008/T6 | Verify two versions, approved rollback, offline isolation and switch failure against the independent live and persisted states. | Bekliyor |
| F-008/T8 | Developer | K1–K4 | F-008/T5 | Record mandatory CI for the tested candidate, or why CI is inapplicable. | Bekliyor |
| F-008/T7 | Product Owner | K1–K4 | F-008/T8 | Record the reports, criterion outcomes and acceptance decision for the verified revision. | Bekliyor |
| F-008/T9 | Developer | K1–K4 | F-008/T7 | Integrate the accepted source and record authorized issue and worktree closure. Then unblock F-007/T9. | Bekliyor |

## Reopened tasks

- F-008/T1–T4 and T6 · `c06338b` review found that rollback included an active hostname that had never been published, repeated offline calls could add false history, and a transient database failure followed by an identical retry lacked regression evidence. The Architect also identified a change in how MCP reports definitive failures. The Developer corrected these cases and the regression suite passed. Re-review is in progress. [Evidence](teslim-kaydi.md#developer-evidence).
