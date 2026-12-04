# F-006 · Approved publication tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **F-006**. Start after: [F-005](../F-005-scanning-and-preview/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-006/T1 | Developer | K1 | Parent prerequisites | Open the dashboard from Codex and obtain explicit confirmation from the signed-in owner for the action, target and sealed content. | Pending |
| F-006/T2 | Developer | K2 | F-006/T1 | Create the immutable version on approval and commit publication state and history. | Pending |
| F-006/T3 | Developer | K3 | F-006/T2 | Resolve the live hostname through Caddy to the selected durable version. | Pending |
| F-006/T4 | Developer | K1–K3 | F-006/T1, F-006/T2, F-006/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-006/T5 | Tester | K1–K4 | F-006/T4 | Compare preview and public HTTPS hashes and reject reuse of approval for changed content. | Pending |
| F-006/T6 | Reviewer | K1–K4 | F-006/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-006/T7 | Product Owner | K1–K4 | F-006/T5, F-006/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
