# F-001 · Account registration tasks

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Feature plan](plan-prev1.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS-prev1.md#phase-1)

Parent item: **F-001**. Implementation starts on the accepted runtime contracts. Integration requires [T-002](../T-002-production-deployment/plan-prev1.md). Local K identifiers refer to the feature plan. The following rows are leaf tasks.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| F-001/T1 | Developer | K1 | ADR-0001, ADR-0006 | Capture explicit policy acceptance, versions, registration IP and timestamps with the account. | Completed · 86e5650 · [behavioral evidence](test-86e5650.md) |
| F-001/T2 | Developer | K2 | F-001/T1 | Deliver verification email and gate dashboard sign-in on successful verification. | Completed · 86e5650 · [behavioral evidence](test-86e5650.md) |
| F-001/T3 | Developer | K3 | F-001/T2 | Render account status as text and color after sign-in for both account states. | Completed · 86e5650 · [behavioral evidence](test-86e5650.md) |
| F-001/T4 | Developer | K1–K3 | F-001/T1, F-001/T2, F-001/T3, T-002 | Record the integrated candidate commit and full applicable build result. Identify the included task deliveries. | Completed · 86e5650 · [integration record](teslim-kaydi.md) |
| F-001/T5 | Tester | K1–K4 | F-001/T4 | Compare verified and unverified sign-in and inspect the persisted consent evidence. | Completed · 86e5650 · [behavioral evidence](test-86e5650.md) |
| F-001/T6 | Reviewer | K1–K4 | F-001/T4 | Review the candidate changes, dependencies and failure handling. Include the Architect's assessment of this exact commit. | Completed · 86e5650 · [independent review](review-86e5650.md) |
| F-001/T7 | Product Owner | K1–K4 | F-001/T5, F-001/T6 | Decide acceptance against the tested revision and record the reports, criterion outcomes and decision. | Completed · 86e5650 · [PO acceptance](teslim-kaydi.md) |

## Reopened tasks

Record the task ID, affected candidate and reason here. Append the verified replacement candidate and closing evidence to the same entry.

F-001/T2 · eee9e9b · Reopened after Developer reported a committed but unverifiable account following transient SMTP failure. Closed on bc0d2c7. The SMTP 451 retry and subsequent verification passed on local PostgreSQL and the test mailbox.

F-001/T1 · 591019f · Reopened to preserve existing data while enforcing global BIGINT assignment. Developer verified migration, preserved references and global IDs on 363b08b.
F-001/T2 · 591019f · Reopened to commit the verification transition and history together. Developer verified transactional rollback and concurrent replay on 363b08b.

2026-12-04 · Delivery cleanup. [PR 19](https://github.com/yildizib/codomain/pull/19) merged to develop at dd5cc9a4. The Developer verified the acceptance records survived and removed .worktrees/f-001 and the local and remote feature/account-registration-14 branches.
