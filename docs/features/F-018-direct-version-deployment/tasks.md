# F-018 Version preview and direct publication tasks

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Owner | Criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| <a id="f-018-t1"></a>F-018/T1 | Developer | K3–K4 | F-017 | Deploy a clean draft or retained snapshot without repeated version creation. Implement idempotent outcomes and explicit stale revision conflict resolution. | Waiting |
| <a id="f-018-t2"></a>F-018/T2 | Developer | K3–K4 | F-018/T1 | Create revocable fixed version URLs and apply the existing 50-version rules. Close grants when a version is removed. | Waiting |
| <a id="f-018-t3"></a>F-018/T3 | Developer | K3–K4 | F-018/T2 | Publish directly through an active token onto the stable platform address. Preserve live output on failure and preserve existing hostname routes. | Waiting |
| <a id="f-018-t4"></a>F-018/T4 | Developer | K3–K4 | F-018/T3 | Verify version preview, direct deploy, rollback, retention and legacy deployment compatibility with independent HTTP and database readback. | Waiting |
| <a id="f-018-t10"></a>F-018/T10 | Developer | K3–K4 | F-018/T1, F-018/T2, F-018/T3, F-018/T4 | Fix the integrated candidate and record its commit and included deliveries. | Waiting |
| <a id="f-018-t11"></a>F-018/T11 | Reviewer | K3–K4 | F-018/T10 | Review the fixed candidate and record the architectural assessment. | Waiting |
| <a id="f-018-t12"></a>F-018/T12 | Developer | K3–K4 | F-018/T11 | Verify the full build or valid artifact on the reviewed candidate. | Waiting |
| <a id="f-018-t13"></a>F-018/T13 | Tester | K3–K4 | F-018/T12 | Run independent pre-approval verification on the fixed candidate. | Waiting |
| <a id="f-018-t14"></a>F-018/T14 | Developer | K3–K4 | F-018/T13 | Verify applicable CI or record why it is inapplicable. | Waiting |
| <a id="f-018-t15"></a>F-018/T15 | Tester | K3–K4 | F-018/T14 | Record final criterion-level evidence on the candidate. | Waiting |
| <a id="f-018-t16"></a>F-018/T16 | QA | K3–K4 | F-018/T15 | Assess candidate quality and evidence. | Waiting |
| <a id="f-018-t17"></a>F-018/T17 | Product Owner | K3–K4 | F-018/T16 | Record acceptance and rationale. | Waiting |
| <a id="f-018-t18"></a>F-018/T18 | Developer | K3–K4 | F-018/T17 | Deliver the accepted candidate and close authorized resources. | Waiting |
