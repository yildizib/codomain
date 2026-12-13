# F-005 · Scanning and preview tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-1)

Parent item: **F-005**. Start after: [F-004](../F-004-durable-mcp-uploads/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-005/T1 | Integration Developer · feature/scanning-preview-26 · .worktrees/f-005 | K1 | Parent prerequisites | Claim work under a lease and validate paths, boundaries and every ClamAV result. | Completed · 5496aa7 · [acceptance record](teslim-kaydi.md) |
| F-005/T2 | Storage Developer · feature/sealed-artifacts-26 · .worktrees/f-005-seal | K2 | F-005/T1 | Persist clean sealed content and its manifest before exposing a preview reference. | Completed · 5496aa7 · [acceptance record](teslim-kaydi.md) |
| F-005/T3 | Preview Developer · feature/preview-serving-26 · .worktrees/f-005-preview | K3 | F-005/T2 | Serve a time-limited revocable preview on an isolated origin through Caddy. | Completed · 5496aa7 · [acceptance record](teslim-kaydi.md) |
| F-005/T4 | Developer | K1–K3 | F-005/T1, F-005/T2, F-005/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Completed · 5496aa7 · [acceptance record](teslim-kaydi.md) |
| F-005/T5 | Tester | K1–K4 | F-005/T4 | Exercise clean, incomplete and failed scans plus expired and revoked preview links. | Completed · 5496aa7 · [acceptance record](teslim-kaydi.md) |
| F-005/T6 | Reviewer | K1–K4 | F-005/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Completed · 5496aa7 · [acceptance record](teslim-kaydi.md) |
| F-005/T7 | Product Owner | K1–K4 | F-005/T5, F-005/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Completed · 5496aa7 · [acceptance record](teslim-kaydi.md) |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

F-005/T1–T4 · c0a9421 · Reopened after independent verification of an unreferenced sealed directory from a stale worker and a missing service-worker restriction on preview responses. See [test](test-c0a9421.md) and [review](review-c0a9421.md). Closed on 5496aa7 after independent stale-attempt cleanup, committed-winner preservation and browser policy checks.
