# F-017 Working drafts tasks

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Owner | Criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| <a id="f-017-t1"></a>F-017/T1 | Developer | K1, K3 | T-010, T-011 | Fixed commit `51a7b06`. Node 22.14 build, lint, format and focused isolated PostgreSQL regression passed on matching file hashes. Combined verification remains open. [Issue #77](https://github.com/yildizib/codomain/issues/77). | Ready for integration |
| <a id="f-017-t2"></a>F-017/T2 | Developer (`ses_d8c9fedc0ffesml5Mp7aEXO6bU`) | K2, K4 | F-017/T1 | Fixed commit `783516d` matches tested bytes. The regression reproduced the old Worker exit and passed after correction; 11 affected checks and 7/7 changed executable Worker lines passed. Combined verification pending. | Ready for integration |
| <a id="f-017-t3"></a>F-017/T3 | Developer (`ses_d8c9fedc0ffesml5Mp7aEXO6bU`) | K3 | F-017/T2 | Fixed commit `cb20549` matches the tested 271-file manifest. Eight K3 checks passed; 99 ordinary tests passed with five opt-in skips; T3 changed-line coverage is 122/129. Combined coverage and independent evidence remain open. [Evidence](delivery-record.md#current-handoff-note). | Ready for integration |
| <a id="f-017-t10"></a>F-017/T10 | Developer (`ses_d8c9fedc0ffesml5Mp7aEXO6bU`) | K1–K4 | F-017/T1, F-017/T2, F-017/T3 | Replacement candidate `783516d` passed integration and affected compatibility checks, with 780/849 feature-wide changed executable lines covered. [Evidence](delivery-record.md#current-handoff-note). | Completed |
| <a id="f-017-t11"></a>F-017/T11 | Reviewer (`ses_d8c5c6239ffesdC24PlrF4hb5u`) | K1–K4 | F-017/T10 | Reviewer and Architect passed the same replacement candidate `783516d`; the Worker cleanup finding is closed. [Evidence](delivery-record.md#current-handoff-note). | Completed |
| <a id="f-017-t12"></a>F-017/T12 | Developer (`ses_d8c9fedc0ffesml5Mp7aEXO6bU`) | K1–K4 | F-017/T11 | Full build passed on `783516d`; all 88 outputs were hashed and retained. [Evidence](delivery-record.md#current-handoff-note). | Completed |
| <a id="f-017-t13"></a>F-017/T13 | Independent Tester (no active assignment) | K1–K4 | F-017/T12 | Stopped by user request. Tester reported K1, K2 and K4 PASS on `783516d`; K3 owner revocation through MCP is unverified. Final report and manifest recheck remain open. No pre-CI approval. [Current handoff](memory://main/projects/yildizib/codomain/f-017-handoff). | Blocked |
| <a id="f-017-t14"></a>F-017/T14 | Developer | K1–K4 | F-017/T13 | Verify applicable CI or record why it is inapplicable. | Waiting |
| <a id="f-017-t15"></a>F-017/T15 | Tester | K1–K4 | F-017/T14 | Record final criterion-level evidence on the candidate. | Waiting |
| <a id="f-017-t16"></a>F-017/T16 | QA | K1–K4 | F-017/T15 | Assess candidate quality and evidence. | Waiting |
| <a id="f-017-t17"></a>F-017/T17 | Product Owner | K1–K4 | F-017/T16 | Record acceptance and rationale. | Waiting |
| <a id="f-017-t18"></a>F-017/T18 | Developer | K1–K4 | F-017/T17 | Deliver the accepted candidate and close authorized resources. | Waiting |

History: F-017/T3 at `eb35777` plus uncommitted T3 changes: the Architect found that the TLS guard could reject a legitimate one-label draft-prefixed platform site. The scoped regression passed on the tested tree frozen in `cb20549`; combined verification remains open.

History: F-017/T2, T10, and T11 at `cb20549`: draft cleanup failure can terminate the Worker before the legacy queue is serviced. The regression and integration passed at `783516d`, and the Reviewer and Architect verified closure on that SHA.
