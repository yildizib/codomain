# F-017 Working drafts tasks

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Owner | Criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| <a id="f-017-t1"></a>F-017/T1 | Developer | K2–K3 | T-010 | Create and seed owned drafts with persistent draft identity and a revocable working address. | Waiting |
| <a id="f-017-t2"></a>F-017/T2 | Developer | K2–K3 | F-017/T1 | Accept ordered add, replace and delete batches. Reject stale draft revisions. Apply a complete scanned manifest atomically and preserve the last clean head on failure. | Waiting |
| <a id="f-017-t3"></a>F-017/T3 | Developer | K2–K3 | F-017/T2 | Serve the draft and its assets by capability over nested HTTP. Verify signed-out and revoked requests, compatibility and browser content. | Waiting |
| <a id="f-017-t10"></a>F-017/T10 | Developer | K2–K3 | F-017/T1, F-017/T2, F-017/T3 | Fix the integrated candidate and record its commit and included deliveries. | Waiting |
| <a id="f-017-t11"></a>F-017/T11 | Reviewer | K2–K3 | F-017/T10 | Review the fixed candidate and record the architectural assessment. | Waiting |
| <a id="f-017-t12"></a>F-017/T12 | Developer | K2–K3 | F-017/T11 | Verify the full build or valid artifact on the reviewed candidate. | Waiting |
| <a id="f-017-t13"></a>F-017/T13 | Tester | K2–K3 | F-017/T12 | Run independent pre-approval verification on the fixed candidate. | Waiting |
| <a id="f-017-t14"></a>F-017/T14 | Developer | K2–K3 | F-017/T13 | Verify applicable CI or record why it is inapplicable. | Waiting |
| <a id="f-017-t15"></a>F-017/T15 | Tester | K2–K3 | F-017/T14 | Record final criterion-level evidence on the candidate. | Waiting |
| <a id="f-017-t16"></a>F-017/T16 | QA | K2–K3 | F-017/T15 | Assess candidate quality and evidence. | Waiting |
| <a id="f-017-t17"></a>F-017/T17 | Product Owner | K2–K3 | F-017/T16 | Record acceptance and rationale. | Waiting |
| <a id="f-017-t18"></a>F-017/T18 | Developer | K2–K3 | F-017/T17 | Deliver the accepted candidate and close authorized resources. | Waiting |
