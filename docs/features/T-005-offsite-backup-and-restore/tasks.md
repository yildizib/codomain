# T-005 · Offsite backup and restore tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **T-005**. Full implementation and integration depend on [T-002](../T-002-production-deployment/plan.md), [F-004](../F-004-durable-mcp-uploads/plan.md) and [F-006](../F-006-approved-publication/plan.md). T1a and the staged integrity check T3a–T3c use the accepted storage and deployment contracts. Local K identifiers refer to the feature plan. Parent rows are excluded from the completion count.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-005/T1 | Product Owner | K1 | T1a, T1b | Confirm the architecture and operating policy. | Engelli |
| T-005/T1a | t005_mimar | K1, K3, K4 | Accepted storage contracts | Architecture recommendation accepted in [the plan](plan.md#architecture-and-sequencing). The staged validator has no destination or publication dependency. | Tamamlandı |
| T-005/T1b | Product Owner | K1 | T1a | Agree destination, retention, acceptable data loss and recovery time. Values and authorized target are open. | Engelli |
| T-005/T2 | Developer | K2 | T1, T-002, F-004, F-006 | Quiesce writes and cleanup, drain writers and encrypt a common database, files and TLS snapshot with a manifest. | Bekliyor |
| T-005/T3 | Developer | K3, K4 | T3a–T3d | Staged verifier independently passed. Clean-host restore requires T2 and an authorized recovery environment. | Engelli |
| T-005/T3a | t005_validator | K3, K4 | T1a | Preserve the staged verifier and freeze an integrated candidate on the `develop` base containing PR #29. Branch `codex/feature/offsite-recovery-30`, worktree `.worktrees/t-005`. | Sürüyor |
| T-005/T3b | t005_reviewer | K3, K4 | T3a | Verify staged verifier scope and include the Architect assessment of the integrated candidate. | Bekliyor |
| T-005/T3c | t005_tester | K3, K4 | T3b | Independently verify staged integrity, read-only behavior and the combined regression suite on the integrated candidate. | Bekliyor |
| T-005/T3d | Developer | K3, K4 | T2, T3c | Restore on a clean host with independently recoverable credentials and validate references before opening traffic. | Bekliyor |
| T-005/T4 | Developer | K1–K4 | T1, T2, T3 | Record the integrated candidate commit, included deliveries and full build. | Bekliyor |
| T-005/T6 | Reviewer | K1–K4 | T4 | Review the integrated candidate, close code blockers and include the Architect's assessment of that commit. | Bekliyor |
| T-005/T5 | Tester | K1–K4 | T6 | Recover live content and pending work from offsite storage and verify rejection of mismatched content. | Bekliyor |
| T-005/T8 | Developer | K1–K4 | T5 | Verify applicable mandatory CI for the same commit after Tester PASS or record why CI is inapplicable. | Bekliyor |
| T-005/T7 | Product Owner | K1–K4 | T8 | Record same-commit reports, criterion outcomes and the final acceptance decision. | Bekliyor |
| T-005/T9 | t005_validator | Staged verifier | T10 | Merge the verified staged verifier in [PR #31](https://github.com/yildizib/codomain/pull/31), close [issue #30](https://github.com/yildizib/codomain/issues/30) at the user's direction and record scoped branch and worktree cleanup. | Bekliyor |
| T-005/T10 | Product Owner | Staged verifier | T3c | Record local integration acceptance and the applicable CI result for PR #31. | Bekliyor |
| T-005/T11 | Developer | K1–K4 | T7 | Integrate the full backup and restore candidate after independent recovery acceptance. | Bekliyor |

## Reopened tasks

- T-005/T3a–T3c · `584c065` passed build, lint, format, 14 focused cases, 24 regression passes and 127/127 targeted executable lines. [Review](review-584c065.md) and [independent test](test-584c065.md) preserve that evidence. Reopened to test against `develop` after PR #29.
