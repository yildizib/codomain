# T-007 Encrypted offsite checkpoint tasks

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Owner | Criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| <a id="t-007-t8"></a>T-007/T8 | Developer | K8 | T-010 | Reconcile resources and closeout evidence for the five prior merged checkpoint component deliveries. Preserve evidence and clean up individually eligible resources. | Waiting |
| <a id="t-007-t1"></a>T-007/T1 | Developer | K8 | F-017, F-018 | Record operator-approved destination, retention, recovery point and recovery time. Derive the backup schedule. | Waiting |
| <a id="t-007-t2"></a>T-007/T2 | Developer | K8 | T-007/T1 | Capture a consistent encrypted checkpoint from admitted writes, PostgreSQL, quarantine, sealed content and Caddy state. Verify remote storage and resume writes after failures. | Waiting |
| <a id="t-007-t3"></a>T-007/T3 | Developer | K8 | T-007/T2 | Restore privately and verify manifests, durable draft and preview references, accepted uploads, selected versions and TLS material before ingress. | Waiting |
| <a id="t-007-t4"></a>T-007/T4 | Developer | K8 | T-007/T3 | Validate consistent backup and restore on the combined candidate and record independent evidence. | Waiting |
| <a id="t-007-t10"></a>T-007/T10 | Developer | K8 | T-007/T1, T-007/T2, T-007/T3, T-007/T4, T-007/T8 | Fix the integrated candidate and record its commit and included deliveries. | Waiting |
| <a id="t-007-t11"></a>T-007/T11 | Reviewer | K8 | T-007/T10 | Review the fixed candidate and record the architectural assessment. | Waiting |
| <a id="t-007-t12"></a>T-007/T12 | Developer | K8 | T-007/T11 | Verify the full build or valid artifact on the reviewed candidate. | Waiting |
| <a id="t-007-t13"></a>T-007/T13 | Tester | K8 | T-007/T12 | Run independent pre-approval verification on the fixed candidate. | Waiting |
| <a id="t-007-t14"></a>T-007/T14 | Developer | K8 | T-007/T13 | Verify applicable CI or record why it is inapplicable. | Waiting |
| <a id="t-007-t15"></a>T-007/T15 | Tester | K8 | T-007/T14 | Record final criterion-level evidence on the candidate. | Waiting |
| <a id="t-007-t16"></a>T-007/T16 | QA | K8 | T-007/T15 | Assess candidate quality and evidence. | Waiting |
| <a id="t-007-t17"></a>T-007/T17 | Product Owner | K8 | T-007/T16 | Record acceptance and rationale. | Waiting |
| <a id="t-007-t18"></a>T-007/T18 | Developer | K8 | T-007/T17 | Deliver the accepted candidate and close authorized resources. | Waiting |
