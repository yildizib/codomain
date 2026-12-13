# F-006 · Approved publication tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-1)

Parent item: **F-006**. Start after: [F-005](../F-005-scanning-and-preview/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-006/T1 | f006_publication | K1 | F-005 | `000b309` revalidates the session at the decision write. The focused PostgreSQL concurrency check passed. Branch `codex/feature/approved-publication-28`, worktree `.worktrees/f-006`. | Completed |
| F-006/T2 | f006_publication | K2, K4 | F-006/T1 implementation | Corrected in `843cd95`: atomic history and decision expiry tested. Changed-artifact rejection preserved the previous live hash over fixture Caddy HTTPS. Same branch and worktree as T1. | Completed |
| F-006/T3 | f006_routing | K3, K4 | F-006/T2 read contract | Routing delivery `7b4c5b012c2c90ef47221e598e9712f419528b58`; build, lint, format and focused live-listener tests passed. Integrated PostgreSQL and Caddy HTTPS remain T4/T5 evidence. Branch `codex/feature/publication-routing-28`, worktree `.worktrees/f-006-routing`. | Completed |
| F-006/T4 | f006_publication | K1–K4 | F-006/T1, F-006/T2, F-006/T3 | Candidate `000b3097163747406a0661f40239a2f5ae84e71d` in `.worktrees/f-006`. Build, lint, format, 12 tests (one optional skip), fixture Caddy TLS and 523/571 changed executable lines verified. | Completed |
| F-006/T6 | f006_reviewer | K1–K4 | F-006/T4 | [Review](review-000b309.md) of `000b3097163747406a0661f40239a2f5ae84e71d` closes all code blockers and includes the Architect's compatible assessment of the same commit. | Completed |
| F-006/T5 | f006_tester | K1–K4 local | F-006/T6 | [Tester report](test-000b309.md) and [embedded browser retest](teslim-kaydi.md#current-handoff) verified the Worker, Caddy, approval flow and matching live bytes on `000b309`. | Completed |
| F-006/T8 | Developer | K1–K4 local | F-006/T5 | CI inapplicable. The candidate has no application workflow and `develop` has no required application check. | Completed |
| F-006/T7 | Product Owner | K1–K4 local | F-006/T8 | [Acceptance record](teslim-kaydi.md#final-acceptance) records the user-authorized `develop` merge on local evidence. | Completed |
| F-006/T9 | f006_publication | K1–K4 local | F-006/T7 | [PR #29](https://github.com/yildizib/codomain/pull/29) merged into `develop` at `a2b3e8f`. Issue #28 closed. Both task worktrees and both local and remote branch refs were removed after archiving. [Closure record](https://github.com/yildizib/codomain/issues/28#issuecomment-7433372445). | Completed |
| F-006/T10 | Independent Tester | K4 public, K9 | T27, T31 | Independent external HTTPS, access isolation, owner approval and matching sealed preview/live bytes passed on the accepted pilot. | Completed |
| F-006/P1 | Developer | #72 preparation | Prior work | Prepared and verified the working environment. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T11 | Architect | K5–K8 | P1 | ADR-0018 architecture accepted. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T12 | Developer | K5–K8 | T11, T29 | Implemented the static pilot and browser correction. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T18 | Developer | K6, K8 | T11, T12 | Implemented certificate collision checks. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T19 | Developer | K5–K8 | T11, T12, T18 | Integrated and froze the accepted candidate. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T20 | Reviewer and Architect | K5–K8 | T19 | Review passed and architecture aligned on the accepted candidate. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T21 | Developer | K5–K8 | T20 | Built and verified the locked application image. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T22 | Independent Tester | K5–K8 | T21 | Independent acceptance passed on the accepted candidate. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T23 | Developer | K5–K8 | T22 | Mandatory application CI was inapplicable under the checked requirements. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T24 | Independent Tester | K5–K8 | T23 | Final local acceptance passed. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T25 | QA | K5–K8 | T20, T21, T24 | Local quality assessment passed. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T26 | Product Owner | K5–K8 | T25 | Accepted the local candidate. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T27 | Deployment Developer | Platform pilot, K9 | T26, T30, T31 | Completed the authorized deployment and retained its operating resources. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T28 | Product Owner | Platform pilot | T10, T27 | Accepted the public synthetic pilot. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T29 | Architect | K5 | T22 | Approved the browser-policy correction. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T30 | Reviewer and Architect | K9 | T27 bundle | Reviewed the pilot operational configuration. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |
| F-006/T31 | Independent Tester | K9 | T30 | Passed private pilot access and mail checks. [Acceptance record](teslim-kaydi.md#f-006t28-public-pilot-acceptance). | Completed |

## Reopened tasks

- F-006/T1 · `a4113cc` · [Review](review-a4113cc.md) identified missing upload-operation handoff and dashboard decision protections. Developer verified the fix in `843cd95` with the registration/MCP/dashboard test.
- F-006/T2 · `a4113cc` · [Review](review-a4113cc.md) identified missing transition history and evidence that changed content preserves the existing live version when rejected. Developer verified `843cd95` with PostgreSQL and the trusted Caddy TLS fixture.
- F-006/T4 · `a4113cc` · T1/T2 fixes required a replacement integrated candidate. Developer froze `843cd95` after the full build and applicable checks. See the [delivery record](teslim-kaydi.md#developer-evidence).
- F-006/T1, F-006/T4 · `843cd95` · [Review](review-843cd95.md) confirmed the earlier findings were resolved except for session expiry at the dashboard decision write. Developer verified the targeted fix and rebuilt `000b309`. [Reviewer and Architect](review-000b309.md) confirmed the correction on that candidate.
