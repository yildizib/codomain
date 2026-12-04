# F-001 · Account registration tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **F-001**. Start after: [T-002](../T-002-production-deployment/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-001/T1 | Developer | K1 | Parent prerequisites | Capture explicit policy acceptance, versions, registration IP and timestamps with the account. | Pending |
| F-001/T2 | Developer | K2 | F-001/T1 | Deliver verification email and gate dashboard sign-in on successful verification. | Pending |
| F-001/T3 | Developer | K3 | F-001/T2 | Render account status as text and color after sign-in for both account states. | Pending |
| F-001/T4 | Developer | K1–K3 | F-001/T1, F-001/T2, F-001/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-001/T5 | Tester | K1–K4 | F-001/T4 | Compare verified and unverified sign-in and inspect the persisted consent evidence. | Pending |
| F-001/T6 | Reviewer | K1–K4 | F-001/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-001/T7 | Product Owner | K1–K4 | F-001/T5, F-001/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
