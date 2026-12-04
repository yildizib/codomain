# F-016 · Custom HTTPS and linked publication tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-4)

Parent item: **F-016**. Start after: [F-008](../F-008-updates-rollback-and-offline-control/plan.md), [F-014](../F-014-connect-existing-domains/plan.md), [F-015](../F-015-domain-purchase/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-016/T1 | Developer | K1 | Parent prerequisites | Agree SSL provider, wildcard coverage and approval behavior when hostname membership changes. | Pending |
| F-016/T2 | Developer | K2 | F-016/T1 | Support customer certificates without an extra SSL fee and fulfill purchased certificates. | Pending |
| F-016/T3 | Developer | K3 | F-016/T2 | Serve eligible addresses through Caddy and coordinate shared live versions with per-address status. | Pending |
| F-016/T4 | Developer | K1–K3 | F-016/T1, F-016/T2, F-016/T3 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Pending |
| F-016/T5 | Tester | K1–K4 | F-016/T4 | Publish and roll back across two HTTPS hosts, then repeat with one offline and verify both certificate paths. | Pending |
| F-016/T6 | Reviewer | K1–K4 | F-016/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Pending |
| F-016/T7 | Product Owner | K1–K4 | F-016/T5, F-016/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
