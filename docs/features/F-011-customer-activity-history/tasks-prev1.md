# F-011 · Customer activity history tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-3)

Parent item: **F-011**. Start after: [T-002](../T-002-production-deployment/plan-prev1.md), [F-002](../F-002-mcp-credentials/plan-prev1.md), [F-008](../F-008-updates-rollback-and-offline-control/plan-prev1.md). Use a real deletion from [F-009](../F-009-version-retention/tasks-prev1.md) in the history check. Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-011/T0 | f011_mimar | K1–K4 | Parent prerequisites | Product Owner accepted typed history and observation design in [ADR-0012](../../architecture/adr/0012-account-private-activity-history.md). | Completed |
| F-011/T1 | f011_developer | K1 | F-011/T0 | Additive activity migration retained existing rows. Scoped projection showed state/removal history and omitted legacy denied targets. Branch `codex/feature/customer-activity-40`, worktree `.worktrees/f-011`. | Completed |
| F-011/T2 | f011_developer | K2 | F-011/T1 | Actual MCP publish, rollback and failed apply show correct source and action. Proved resource labels passed; denied attempts retain no target ID. | Completed |
| F-011/T3 | f011_developer | K3 | F-011/T2 | Active and inactive owned reads, no-store, cursor isolation, ordering ties and exclusion of secrets passed. | Completed |
| F-011/T4 | f011_developer | K1–K4 | F-011/T1, F-011/T2, F-011/T3 | Corrected build, lint and format passed. Bounded package suite passed 33 cases and mapped 416/441 changed executable lines. [Developer evidence](teslim-kaydi.md#developer-evidence). | Completed |
| F-011/T6 | f011_reviewer | K1–K4 | F-011/T4 | Reviewer and Architect accepted exact `3c95ac1` against ADR-0012. [Exact evidence](https://github.com/yildizib/codomain/issues/40#issuecomment-7434800148). | Completed |
| F-011/T5 | f011_tester | K1–K4 | F-011/T6 | Independent Docker PostgreSQL fixtures passed ownership, actual MCP deletion/replay, failure attribution, paging and tested secret exclusion on `3c95ac1`. [Exact evidence](https://github.com/yildizib/codomain/issues/40#issuecomment-7434800148). | Completed |
| F-011/T8 | Product Owner | K1–K4 | F-011/T5 | Inapplicable. No tracked application workflow or required develop rule at acceptance. | Completed |
| F-011/T7 | Product Owner | K1–K4 | F-011/T8 | Accepted `3c95ac1` on independent K1–K4 PASS and exact review. [Acceptance](teslim-kaydi.md#final-acceptance). | Completed |
| F-011/T9 | f011_developer | K1–K4 | F-011/T7 | Integrate the accepted candidate, close [issue #40](https://github.com/yildizib/codomain/issues/40) and record scoped cleanup. | Completed · [closure evidence](https://github.com/yildizib/codomain/issues/40#issuecomment-7434850529) |

## Reopened tasks

- F-011/T2, T4 and T6 · On `c28a180`, the definitive failure of an authenticated MCP publication was labeled as a worker action. Corrected source, action and owned resource associations passed same-head review and independent verification on `3c95ac1`. [Exact evidence](https://github.com/yildizib/codomain/issues/40#issuecomment-7434800148).
