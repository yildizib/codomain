# F-008 · Updates rollback and offline control tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-2)

Parent item: **F-008**. Start after: [F-006](../F-006-approved-publication/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-008/T1 | f008_developer | K1 | F-006 merged source, accepted ADR-0009 | Corrected rollback preserved both the explicitly offline and never-published siblings. Branch `codex/feature/rollback-offline-33`, worktree `.worktrees/f-008`. | Completed |
| F-008/T2 | f008_developer | K2 | F-008/T1 | Repeat offline, never-published hostname, and site with no selected version left publication history unchanged. | Completed |
| F-008/T3 | f008_developer | K3 | F-008/T2 | Forced SQL interruption preserved prior state and allowed an identical retry. An MCP retry of a definitive rejection returned the same error and left one failure record. | Completed |
| F-008/T4 | f008_developer | K1–K4 | F-008/T1, F-008/T2, F-008/T3 | Build, lint, format, 26 ordinary test cases and local HTTPS passed. Reproducible changed executable line coverage was 230/230. [Developer evidence](teslim-kaydi.md#developer-evidence). | Completed |
| F-008/T6 | f008_reviewer | K1–K4 | F-008/T4 | Re-review and same-commit Architect opinion passed for `e940706`. Reviewer reproduced the 230/230 line mapping. [Evidence](https://github.com/yildizib/codomain/pull/35). | Completed |
| F-008/T5 | f008_tester | K1–K4 | F-008/T6 | Independent test passed on `e940706`. Local Caddy served V2 then approved rollback V1 and preserved V1 after failure. Separate reads verified both write orders and retry after an interrupted write. [Evidence](https://github.com/yildizib/codomain/pull/35). | Completed |
| F-008/T8 | Developer | K1–K4 | F-008/T5 | No tracked application workflow or required develop check applied. [Evidence](https://github.com/yildizib/codomain/pull/35). | Completed |
| F-008/T7 | Product Owner | K1–K4 | F-008/T8 | Accepted `e940706` on the exact review, independent local TLS and persisted state checks. [Acceptance](https://github.com/yildizib/codomain/pull/35). | Completed |
| F-008/T9 | f008_developer | K1–K4 | F-008/T7 | [PR #35](https://github.com/yildizib/codomain/pull/35) merged at `81221f9` with the tested tree. Issue #33 closed. Worktree and local and remote task branches removed after archiving. [Cleanup evidence](https://github.com/yildizib/codomain/issues/33#issuecomment-7433744396). | Completed |

## Reopened tasks

- F-008/T1–T4 and T6 · `c06338b` review found that rollback included an active hostname that had never been published, repeated offline calls could add false history, and a transient database failure followed by an identical retry lacked regression evidence. The Architect also identified a change in how MCP reports definitive failures. The Developer corrected these cases and the regression suite passed. Re-review is in progress. [Evidence](teslim-kaydi.md#developer-evidence).
