# F-026 · T02.01 — Task checklist

[Plan](plan.md) · [Delivery record](delivery-record.md) · [Main register](../../tasks.md#phase-02--engineering-standards-and-quality)

| Task      | Work                                                                              | Owner              | Criterion | Completion evidence                                            | Status    |
| --------- | --------------------------------------------------------------------------------- | ------------------ | --------- | -------------------------------------------------------------- | --------- |
| T02.01a   | Configure documentation and secret checks for PRs to `develop`.                   | Developer          | K1, K2    | Both jobs passed on #87                                        | Completed |
| T02.01b   | Demonstrate failure and success; distinguish unavailable and inapplicable checks. | Developer          | K3, K4    | Quality profile and #88 negative control against #87           | Completed |
| T02.01-D1 | Integrate and freeze the shared Phase 02 candidate.                               | Developer          | All       | After T02.01a and T02.02a; `43da473`, 74/74 tests              | Completed |
| T02.01-D2 | Review the fixed candidate.                                                       | Reviewer           | All       | After D1; architectural and regression review passed           | Completed |
| T02.01-D3 | Build the documentation.                                                          | Developer          | K1        | After D2; 33 files rendered with Pandoc 3.11                   | Completed |
| T02.01-D4 | Approve candidate and CI plan.                                                    | Tester             | All       | After D3; approved 04:39:48 UTC                                | Completed |
| T02.01-D5 | Open the PR and run positive and negative CI checks.                              | Developer          | K1, K3    | After D4; runs 49464900615 and 49464956944                     | Completed |
| T02.01-D6 | Assess CI evidence.                                                               | Tester             | K1, K3    | After D5; PASS 04:43:07 UTC                                    | Completed |
| T02.01-D7 | Assess quality evidence.                                                          | QA                 | All       | After D6; PASS for pre-merge scope                             | Completed |
| T02.01-D8 | Accept, merge and account for resources. Covers T02.02a.                          | PO, then Developer | All       | After D7; [merge and resource disposition](delivery-record.md) | Completed |

**Progress: 10/10 leaf tasks completed.** [Evidence for the final candidate](https://github.com/yildizib/codomain/pull/87#issuecomment-7723838503).

T02.01a and D1 reopened on `1fad23d` and `616892d` for quoted and list-nested fences. Closed on `43da473` with a shared scanner, 74 passing tests and independent review covering all previous K2 findings.

Reopened: T02.01a and T02.01-D1 on `068e69c2df6f2013ba89ea8c960275cc3a7a1c45`. The review passed, but found that a literal `<!--` inside code hid later broken links from the checker (K2). The PO required the correction before the PR. Reopened again on `773f4c37633eb7eb4e6098ae8a38c575938a6bfe`: the review failed, because an empty fenced block and other fence edge cases still hid later broken links (K2).
