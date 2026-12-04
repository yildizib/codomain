# T-004 · MVP release acceptance tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-5)

Parent item: **T-004**. Start after: [T-001](../T-001-architecture-contracts/plan.md), [T-002](../T-002-production-deployment/plan.md), [F-001](../F-001-account-registration/plan.md), [F-002](../F-002-mcp-credentials/plan.md), [F-003](../F-003-platform-subdomains/plan.md), [F-004](../F-004-durable-mcp-uploads/plan.md), [F-005](../F-005-scanning-and-preview/plan.md), [F-006](../F-006-approved-publication/plan.md), [T-005](../T-005-offsite-backup-and-restore/plan.md), [F-007](../F-007-site-status-and-history/plan.md), [F-008](../F-008-updates-rollback-and-offline-control/plan.md), [F-009](../F-009-version-retention/plan.md), [F-010](../F-010-account-recovery-and-permissions/plan.md), [F-011](../F-011-customer-activity-history/plan.md), [F-012](../F-012-account-and-domain-administration/plan.md), [F-013](../F-013-live-quota-configuration/plan.md), [F-014](../F-014-connect-existing-domains/plan.md), [F-015](../F-015-domain-purchase/plan.md), [F-016](../F-016-custom-https-and-linked-publication/plan.md), [T-003](../T-003-worker-and-mcp-recovery-verification/plan.md), [T-006](../T-006-clean-vps-recovery-verification/plan.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-004/T1 | Developer | K1 | Parent prerequisites | Collect the integrated commit, full build and applicable checks from the integration owner. | Pending |
| T-004/T2 | Tester | K2 | T-004/T1 | Reconcile K1 through K15 with independent Tester evidence on that commit. | Pending |
| T-004/T3 | Reviewer | K3 | T-004/T1 | Obtain the Reviewer report with the Architect's assessment and resolve any blocking findings. | Pending |
| T-004/T4 | Product Owner | K4 | T-004/T2, T-004/T3 | Record the candidate, criterion results, evidence links and justified release decision. | Pending |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.
