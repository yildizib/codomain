# T-006 · Clean VPS recovery verification tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-5)

Parent item: **T-006**. Start after: [T-005](../T-005-offsite-backup-and-restore/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md), [F-009](../F-009-version-retention/plan.md), [F-016](../F-016-custom-https-and-linked-publication/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-006/T1 | Tester | K1 | Parent prerequisites | Prepare a custom HTTPS site, retained version, pending upload and independently available backup. | Pending |
| T-006/T2 | Tester | K2 | T-006/T1 | Exercise pinned upgrade, recreation and same-disk restart and verify storage and external port access. | Pending |
| T-006/T3 | Tester | K3 | T-006/T2 | Restore on a clean VPS without original disks and validate HTTPS, history, rollback and pending work. | Pending |
| T-006/T4 | Tester | K4 | T-006/T3 | Exercise missing and corrupt files and record that restore refuses to open traffic. | Pending |
| T-006/T5 | Reviewer | K1–K4 | T-006/T4 | Review the recorded candidate, evidence and Architect assessment against the applicable MVP criteria. | Pending |
| T-006/T6 | Product Owner | K1–K4 | T-006/T4, T-006/T5 | Decide acceptance from the evidence, record unresolved findings and link the verified commit. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
