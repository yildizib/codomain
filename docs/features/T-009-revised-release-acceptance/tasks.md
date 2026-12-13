# T-009 First general release acceptance tasks

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Owner | Criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| <a id="t-009-t1"></a>T-009/T1 | Developer | K1–K9 | F-017–F-020, T-007, T-008, T-010 | Freeze the integrated release commit, pinned image and configuration. Confirm criteria evidence inventory and CI applicability. | Waiting |
| <a id="t-009-t2"></a>T-009/T2 | Developer | K1–K9 | T-009/T1 | Exercise public DNS for both customer host depths, customer routing, exact dashboard Let’s Encrypt trust and renewal readiness, and the real Codex-to-publication flow from a separate browser. Resolve the .dev HSTS conflict in the [delivery plan](../../PLAN.md#public-browser-deployment-decision). | Blocked |
| <a id="t-009-t3"></a>T-009/T3 | Developer | K1–K9 | T-009/T2 | Record migration rehearsal, previous hostname behavior, browser isolation, and independent recovery evidence on the release candidate. | Waiting |
| <a id="t-009-t10"></a>T-009/T10 | Developer | K1–K9 | T-009/T1, T-009/T2, T-009/T3 | Fix the integrated candidate and record its commit and included deliveries. | Waiting |
| <a id="t-009-t11"></a>T-009/T11 | Reviewer | K1–K9 | T-009/T10 | Review the fixed candidate and record the architectural assessment. | Waiting |
| <a id="t-009-t12"></a>T-009/T12 | Developer | K1–K9 | T-009/T11 | Verify the full build or valid artifact on the reviewed candidate. | Waiting |
| <a id="t-009-t13"></a>T-009/T13 | Tester | K1–K9 | T-009/T12 | Run independent pre-approval verification on the fixed candidate. | Waiting |
| <a id="t-009-t14"></a>T-009/T14 | Developer | K1–K9 | T-009/T13 | Verify applicable CI or record why it is inapplicable. | Waiting |
| <a id="t-009-t15"></a>T-009/T15 | Tester | K1–K9 | T-009/T14 | Record final criterion-level evidence on the candidate. | Waiting |
| <a id="t-009-t16"></a>T-009/T16 | QA | K1–K9 | T-009/T15 | Assess candidate quality and evidence. | Waiting |
| <a id="t-009-t17"></a>T-009/T17 | Product Owner | K1–K9 | T-009/T16 | Record acceptance and rationale. | Waiting |
| <a id="t-009-t18"></a>T-009/T18 | Developer | K1–K9 | T-009/T17 | Deliver the accepted candidate and close authorized resources. | Waiting |
