# F-006 · Approved publication tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **F-006**. Start after: [F-005](../F-005-scanning-and-preview/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-006/T1 | f006_publication | K1 | F-005 | `000b309` revalidates the session at the decision write. The focused PostgreSQL concurrency check passed. Branch `codex/feature/approved-publication-28`, worktree `.worktrees/f-006`. | Tamamlandı |
| F-006/T2 | f006_publication | K2, K4 | F-006/T1 implementation | Corrected in `843cd95`: atomic history and decision expiry tested. Changed-artifact rejection preserved the previous live hash over fixture Caddy HTTPS. Same branch and worktree as T1. | Tamamlandı |
| F-006/T3 | f006_routing | K3, K4 | F-006/T2 read contract | Routing delivery `7b4c5b012c2c90ef47221e598e9712f419528b58`; build, lint, format and focused live-listener tests passed. Integrated PostgreSQL and Caddy HTTPS remain T4/T5 evidence. Branch `codex/feature/publication-routing-28`, worktree `.worktrees/f-006-routing`. | Tamamlandı |
| F-006/T4 | f006_publication | K1–K4 | F-006/T1, F-006/T2, F-006/T3 | Candidate `000b3097163747406a0661f40239a2f5ae84e71d` in `.worktrees/f-006`. Build, lint, format, 12 tests (one optional skip), fixture Caddy TLS and 523/571 changed executable lines verified. | Tamamlandı |
| F-006/T6 | f006_reviewer | K1–K4 | F-006/T4 | [Review](review-000b309.md) of `000b3097163747406a0661f40239a2f5ae84e71d` closes all code blockers and includes the Architect's compatible assessment of the same commit. | Tamamlandı |
| F-006/T5 | f006_tester | K1–K4 local | F-006/T6 | [Tester report](test-000b309.md) and [embedded browser retest](teslim-kaydi.md#current-handoff) verified the Worker, Caddy, approval flow and matching live bytes on `000b309`. | Tamamlandı |
| F-006/T8 | Developer | K1–K4 local | F-006/T5 | CI inapplicable. The candidate has no application workflow and `develop` has no required application check. | Tamamlandı |
| F-006/T7 | Product Owner | K1–K4 local | F-006/T8 | [Acceptance record](teslim-kaydi.md#final-acceptance) records the user-authorized `develop` merge on local evidence. | Tamamlandı |
| F-006/T9 | f006_publication | K1–K4 local | F-006/T7 | [PR #29](https://github.com/yildizib/codomain/pull/29) merged into `develop` at `a2b3e8f`. Issue #28 closed. Both task worktrees and both local and remote branch refs were removed after archiving. [Closure record](https://github.com/yildizib/codomain/issues/28#issuecomment-7433372445). | Tamamlandı |
| F-006/T10 | Tester | K4 public | Authorized public test environment | Verify public DNS and CA, Caddy-managed TLS, matching bytes and ingress from a separate machine. Coordinate the external ingress evidence with [T-006](../T-006-clean-vps-recovery-verification/plan.md). | Engelli |

## Reopened tasks

- F-006/T1 · `a4113cc` · [Review](review-a4113cc.md) identified missing upload-operation handoff and dashboard decision protections. Developer verified the fix in `843cd95` with the registration/MCP/dashboard test.
- F-006/T2 · `a4113cc` · [Review](review-a4113cc.md) identified missing transition history and evidence that changed content preserves the existing live version when rejected. Developer verified `843cd95` with PostgreSQL and the trusted Caddy TLS fixture.
- F-006/T4 · `a4113cc` · T1/T2 fixes required a replacement integrated candidate. Developer froze `843cd95` after the full build and applicable checks. See the [delivery record](teslim-kaydi.md#developer-evidence).
- F-006/T1, F-006/T4 · `843cd95` · [Review](review-843cd95.md) confirmed the earlier findings were resolved except for session expiry at the dashboard decision write. Developer verified the targeted fix and rebuilt `000b309`. [Reviewer and Architect](review-000b309.md) confirmed the correction on that candidate.
