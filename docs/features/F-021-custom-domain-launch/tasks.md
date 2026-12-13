# F-021 Later custom hostname and SSL launch tasks

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Owner | Criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| <a id="f-021-t1"></a>F-021/T1 | Developer | K10 | F-020, T-009 | Verify an explicitly authorized registrar environment, provider contract, reconciliation and automatic DNS. | Waiting |
| <a id="f-021-t2"></a>F-021/T2 | Developer | K10 | F-021/T1 | Verify authorized real SSL issuance and public HTTPS for customer-owned and purchased domains. | Waiting |
| <a id="f-021-t3"></a>F-021/T3 | Developer | K10 | F-021/T2 | Enable and verify linked custom publication and rollback, individual Offline, and restoration on a clean VPS. | Waiting |
| <a id="f-021-t10"></a>F-021/T10 | Developer | K10 | F-021/T1, F-021/T2, F-021/T3 | Fix the integrated candidate and record its commit and included deliveries. | Waiting |
| <a id="f-021-t11"></a>F-021/T11 | Reviewer | K10 | F-021/T10 | Review the fixed candidate and record the architectural assessment. | Waiting |
| <a id="f-021-t12"></a>F-021/T12 | Developer | K10 | F-021/T11 | Verify the full build or valid artifact on the reviewed candidate. | Waiting |
| <a id="f-021-t13"></a>F-021/T13 | Tester | K10 | F-021/T12 | Run independent pre-approval verification on the fixed candidate. | Waiting |
| <a id="f-021-t14"></a>F-021/T14 | Developer | K10 | F-021/T13 | Verify applicable CI or record why it is inapplicable. | Waiting |
| <a id="f-021-t15"></a>F-021/T15 | Tester | K10 | F-021/T14 | Record final criterion-level evidence on the candidate. | Waiting |
| <a id="f-021-t16"></a>F-021/T16 | QA | K10 | F-021/T15 | Assess candidate quality and evidence. | Waiting |
| <a id="f-021-t17"></a>F-021/T17 | Product Owner | K10 | F-021/T16 | Record acceptance and rationale. | Waiting |
| <a id="f-021-t18"></a>F-021/T18 | Developer | K10 | F-021/T17 | Deliver the accepted candidate and close authorized resources. | Waiting |
