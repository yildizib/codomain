# T-008 Clean VPS recovery tasks

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Owner | Criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| <a id="t-008-t1"></a>T-008/T1 | Tester | K7–K8 | T-007, F-020 | Prepare and verify the pinned production fixture with a live platform site, draft, prior version, active and revoked previews, pending upload and saved custom preparation state. | Waiting |
| <a id="t-008-t2"></a>T-008/T2 | Tester | K7–K8 | T-008/T1 | Exercise image upgrade, recreation, same-disk restart and external ingress checks. Compare records and bytes. | Waiting |
| <a id="t-008-t3"></a>T-008/T3 | Tester | K7–K8 | T-008/T2 | Restore to a clean VPS. Verify stable addresses, historical selection, pending recovery and continued custom serving gate. | Waiting |
| <a id="t-008-t4"></a>T-008/T4 | Tester | K7–K8 | T-008/T3 | Demonstrate failed restores keep ingress closed when a referenced file is missing or corrupt. | Waiting |
| <a id="t-008-t10"></a>T-008/T10 | Developer | K7–K8 | T-008/T1, T-008/T2, T-008/T3, T-008/T4 | Fix the integrated candidate and record its commit and included deliveries. | Waiting |
| <a id="t-008-t11"></a>T-008/T11 | Reviewer | K7–K8 | T-008/T10 | Review the fixed candidate and record the architectural assessment. | Waiting |
| <a id="t-008-t12"></a>T-008/T12 | Developer | K7–K8 | T-008/T11 | Verify the full build or valid artifact on the reviewed candidate. | Waiting |
| <a id="t-008-t13"></a>T-008/T13 | Tester | K7–K8 | T-008/T12 | Run independent pre-approval verification on the fixed candidate. | Waiting |
| <a id="t-008-t14"></a>T-008/T14 | Developer | K7–K8 | T-008/T13 | Verify applicable CI or record why it is inapplicable. | Waiting |
| <a id="t-008-t15"></a>T-008/T15 | Tester | K7–K8 | T-008/T14 | Record final criterion-level evidence on the candidate. | Waiting |
| <a id="t-008-t16"></a>T-008/T16 | QA | K7–K8 | T-008/T15 | Assess candidate quality and evidence. | Waiting |
| <a id="t-008-t17"></a>T-008/T17 | Product Owner | K7–K8 | T-008/T16 | Record acceptance and rationale. | Waiting |
| <a id="t-008-t18"></a>T-008/T18 | Developer | K7–K8 | T-008/T17 | Deliver the accepted candidate and close authorized resources. | Waiting |
