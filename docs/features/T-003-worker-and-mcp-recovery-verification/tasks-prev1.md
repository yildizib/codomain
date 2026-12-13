# T-003 · Worker and MCP recovery verification tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-5)

Parent item: **T-003**. Start after: [F-004](../F-004-durable-mcp-uploads/plan-prev1.md), [F-005](../F-005-scanning-and-preview/plan-prev1.md), [F-006](../F-006-approved-publication/plan-prev1.md), [F-008](../F-008-updates-rollback-and-offline-control/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-003/T1 | OpenCode Tester · Terra `low` | K1 | T-003/T5 | [PASS](teslim-kaydi.md#t1t4-independent-tester-assessment) on the production image in `.worktrees/t-003-test`, branch `chore/independent-recovery-test-55`: two MCP instances, competing Workers, one accepted upload. | Completed |
| T-003/T2 | OpenCode Tester · Terra `low` | K2 | T-003/T1 | [PASS](teslim-kaydi.md#t1t4-independent-tester-assessment): MCP B resumes/finalizes same upload, matching bytes. | Completed |
| T-003/T3 | OpenCode Tester · Terra `low` | K3 | T-003/T2 | [PASS](teslim-kaydi.md#t1t4-independent-tester-assessment): natural lease expiry, survivor completion, stale completion false, one artifact. | Completed |
| T-003/T4 | OpenCode Tester · Terra `low` | K4 | T-003/T3 | [PASS](teslim-kaydi.md#t1t4-independent-tester-assessment): observed app/database restarts, retry, independent durable readback and trusted local HTTPS. | Completed |
| T-003/T5 | OpenCode Reviewer · Terra `medium` | K1–K4 | T-003/T8, T-003/T10 | [Reviewer cleared the independent rerun](teslim-kaydi.md#t5-reviewer-assessment) on exact `fc2520a`; Mimar confirms ADR-0001–0004 alignment. | Completed |
| T-003/T6 | Product Owner | K1–K4 | T-003/T4, T-003/T5, T-003/T9 | [Local acceptance recorded](teslim-kaydi.md#final-acceptance) on exact `fc2520a`; external release gates separate. | Completed |
| T-003/T7 | OpenCode Developer · Luna `low` | K1–K4 | T-003/T6 | [PR #56 merged and #55 closed](teslim-kaydi.md#t7-merge-and-cleanup); eligible cleanup verified. | Completed |
| T-003/T8 | OpenCode Mimar · Sol `medium` | K1–K4 | Fixed candidate | `fc2520a` uyumlu; ADR-0001–0004, [candidate architecture and check scope](teslim-kaydi.md#t8-candidate-architecture-assessment). | Completed |
| T-003/T9 | OpenCode QA · Terra `low` | K1–K4 | T-003/T5, final T-003/T4, applicable CI | [QA PASS](teslim-kaydi.md#t9-qa-assessment) for exact `fc2520a`, local acceptance only. | Completed |
| T-003/T10 | OpenCode Developer · Terra `low` | K1–K4 | Fixed candidate | [Full build, 42 passing baseline tests (2 opt-in skips), and production Node 22 image manifest](teslim-kaydi.md#t10-candidate-build-checkpoint) for `fc2520a`. Worktree `.worktrees/t-003-candidate-checks`, branch `codex/chore/t-003-candidate-checks`. | Completed |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

- T-003/T3–T4 · Initial independent `fc2520a` local scanner fixture did not preserve TCP half-close; survivor obtained incomplete response. Correct controlled fixture and rerun full joined journey with unchanged source. [Issue checkpoint](https://github.com/yildizib/codomain/issues/55#issuecomment-7587355046).

- Corrected fixture ran on unchanged `fc2520a`; subsequent joined journey and restart/TLS observations passed before user pause. Final independent report/review and PO acceptance not yet complete; do not merge or close #55 until resumed and verified.

- T-003/T1–T4 · `fc2520a` preliminary reconciliation found no historical link from the ignored build copied into the container to the candidate, and no independent record of the restart action. Reopened T1–T3 and returned T4 to waiting on Reviewer and current evidence; rerun on a clean, traceable build.
  Closed against unchanged `fc2520a` by the [verified production-image rerun and observed restarts](teslim-kaydi.md#t1t4-independent-tester-assessment).
