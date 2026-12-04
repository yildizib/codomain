# F-015 · Domain purchase tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-4)

Parent item: **F-015**. Start after: [F-014](../F-014-connect-existing-domains/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-015/T1 | Developer | K1 | Parent prerequisites | Agree registrar integration and associate purchase intent with account and requested hostname. | Pending |
| F-015/T2 | Developer | K2 | F-015/T1 | Handle provider success, failure and uncertain outcomes before retrying purchase. | Pending |
| F-015/T3 | Developer | K3 | F-015/T2 | Register the purchased hostname and configure routing automatically. | Pending |
| F-015/T4 | Developer | K1–K3 | F-015/T1, F-015/T2, F-015/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-015/T5 | Tester | K1–K4 | F-015/T4 | Verify successful purchase, failed purchase and retry after provider success without duplicating the purchase. | Pending |
| F-015/T6 | Reviewer | K1–K4 | F-015/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-015/T7 | Product Owner | K1–K4 | F-015/T5, F-015/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
