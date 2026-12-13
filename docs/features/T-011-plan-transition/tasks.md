# T-011 Plan transition tasks

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Owner | Criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-011/T1 | Developer | K1–K3 | None | Freeze isolated documentation candidate and report exact commit. | In progress |
| T-011/T2 | Reviewer | K1–K3 | T-011/T1 | Verify archives and release dependency alignment on the fixed candidate with architecture assessment. | Waiting |
| T-011/T3 | Developer | K1–K3 | T-011/T2 | Confirm documentation validation artifact and report build applicability. | Waiting |
| T-011/T4 | Tester | K1–K3 | T-011/T3 | Independently verify closure counts, criteria mapping and links on the candidate. | Waiting |
| T-011/T5 | Developer | K1–K3 | T-011/T4 | Confirm applicable CI or record why it is inapplicable. | Waiting |
| T-011/T6 | Tester | K1–K3 | T-011/T5 | Report independent final outcome for all criteria. | Waiting |
| T-011/T7 | QA | K1–K3 | T-011/T6 | Evaluate the candidate and required evidence. | Waiting |
| T-011/T8 | Product Owner | K1–K3 | T-011/T7 | Record candidate acceptance. | Waiting |
| T-011/T9 | Developer | K1–K3 | T-011/T8 | Publish the accepted candidate and close authorized resources. | Waiting |

T-011/T1 reopened on `704ce9c`. The Architect found stale references to superseded recovery tasks and an ambiguous HTTP browser test fixture. The successor candidate requires fresh review.
