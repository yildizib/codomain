# T-005 · Offsite backup and restore tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **T-005**. Start after: [T-002](../T-002-production-deployment/plan.md), [F-004](../F-004-durable-mcp-uploads/plan.md), [F-006](../F-006-approved-publication/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-005/T1 | Developer | K1 | Parent prerequisites | Agree the backup destination, retention, data-loss window and recovery time with the PO. | Pending |
| T-005/T2 | Developer | K2 | T-005/T1 | Quiesce writes and cleanup, drain active writers and encrypt a common database, files and TLS snapshot with a manifest. | Pending |
| T-005/T3 | Developer | K3 | T-005/T2 | Restore on a clean host using independently recoverable credentials and validate references before opening traffic. | Pending |
| T-005/T4 | Developer | K1–K3 | T-005/T1, T-005/T2, T-005/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| T-005/T5 | Tester | K1–K4 | T-005/T4 | Recover live content and pending work from offsite storage and reject a restore with a mismatched file. | Pending |
| T-005/T6 | Reviewer | K1–K4 | T-005/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| T-005/T7 | Product Owner | K1–K4 | T-005/T5, T-005/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
