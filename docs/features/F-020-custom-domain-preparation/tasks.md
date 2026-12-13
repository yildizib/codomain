# F-020 Custom hostname and certificate preparation tasks

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Owner | Criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| <a id="f-020-t1"></a>F-020/T1 | Developer | K5 | T-010 | Expose existing DNS proof, matching certificate upload, and distinct readiness states. | Waiting |
| <a id="f-020-t2"></a>F-020/T2 | Developer | K5 | F-020/T1 | Enforce the release gate at Web, MCP, background provider jobs, TLS selection and serving paths. Preserve existing allocations and signed migration behavior. | Waiting |
| <a id="f-020-t3"></a>F-020/T3 | Developer | K5 | F-020/T2 | Verify DNS proof and upload, disabled purchase and custom serving, and uninterrupted platform serving end to end. | Waiting |
| <a id="f-020-t10"></a>F-020/T10 | Developer | K5 | F-020/T1, F-020/T2, F-020/T3 | Fix the integrated candidate and record its commit and included deliveries. | Waiting |
| <a id="f-020-t11"></a>F-020/T11 | Reviewer | K5 | F-020/T10 | Review the fixed candidate and record the architectural assessment. | Waiting |
| <a id="f-020-t12"></a>F-020/T12 | Developer | K5 | F-020/T11 | Verify the full build or valid artifact on the reviewed candidate. | Waiting |
| <a id="f-020-t13"></a>F-020/T13 | Tester | K5 | F-020/T12 | Run independent pre-approval verification on the fixed candidate. | Waiting |
| <a id="f-020-t14"></a>F-020/T14 | Developer | K5 | F-020/T13 | Verify applicable CI or record why it is inapplicable. | Waiting |
| <a id="f-020-t15"></a>F-020/T15 | Tester | K5 | F-020/T14 | Record final criterion-level evidence on the candidate. | Waiting |
| <a id="f-020-t16"></a>F-020/T16 | QA | K5 | F-020/T15 | Assess candidate quality and evidence. | Waiting |
| <a id="f-020-t17"></a>F-020/T17 | Product Owner | K5 | F-020/T16 | Record acceptance and rationale. | Waiting |
| <a id="f-020-t18"></a>F-020/T18 | Developer | K5 | F-020/T17 | Deliver the accepted candidate and close authorized resources. | Waiting |
