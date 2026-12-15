# F-026 · T02.01 — Task checklist

[Plan](plan.md) · [Delivery record](delivery-record.md) · [Main register](../../tasks.md#phase-02--engineering-standards-and-quality)

| Task | Work | Owner | Criterion | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T02.01a | Configure GitHub Actions for PRs to `develop` with a documentation build, link and anchor checks, whitespace checks and secret scanning. | Developer | K1, K2 | Workflow, checker and tests; both jobs pass in CI | Ready for integration |
| T02.01b | Demonstrate a failing check and a passing revision. Distinguish unavailable required checks from application checks with no inputs yet. | Developer | K3, K4 | Quality profile section; failing and passing runs | Ready for integration |
| T02.01-D1 | Integrate and freeze the Phase 02 candidate. Covers F-027. | Developer | All | After T02.01a and T02.02a; fixed commit and local check results | In progress |
| T02.01-D2 | Review the fixed candidate. Covers F-027. | Reviewer | All | After D1; PASS on the same commit | Waiting |
| T02.01-D3 | Build the documentation from the fixed candidate. Covers F-027. | Developer | K1 | After D2; render result for the same commit | Waiting |
| T02.01-D4 | Approve the candidate and the CI check plan before the PR opens. Covers F-027. | Tester | All | After D3; criterion results and approval time | Waiting |
| T02.01-D5 | Open the PR, run CI and run the disposable failing PR. | Developer | K1, K3 | After D4; run links and commits | Waiting |
| T02.01-D6 | Assess the CI evidence. Covers F-027. | Tester | K1, K3 | After D5; final criterion results | Waiting |
| T02.01-D7 | Assess quality evidence. Covers F-027. | QA | All | After D6; PASS on the same commit | Waiting |
| T02.01-D8 | Accept, merge and clean up. Covers T02.02a. | PO, then Developer | All | After D7; merge and cleanup evidence | Waiting |

**Progress: 0/10 leaf tasks completed.** Branch `ci/86-phase-02-pr-checks`. The PR changes CI, so the full gate sequence applies.

Reopened: T02.01a and T02.01-D1 on `068e69c2df6f2013ba89ea8c960275cc3a7a1c45`. The review passed, but found that a literal `<!--` inside code hid later broken links from the checker (K2). The PO required the correction before the PR. Reopened again on `773f4c37633eb7eb4e6098ae8a38c575938a6bfe`: the review failed, because an empty fenced block and other fence edge cases still hid later broken links (K2).
