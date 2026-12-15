# F-022 · T00.01 — Task checklist

[Main register](../../tasks.md#phase-00--product-discovery-and-requirements) · [Plan](plan.md) · [Delivery record](delivery-record.md) · [Issue #80](https://github.com/yildizib/codomain/issues/80)

| Task | Work | Owner | Criterion | Dependency and completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T00.01a | Check coverage of the V1 journeys, exclusions, milestones and acceptance checks. | PO | K1 | [Scenario and release-gate trace](plan.md#proposed-v1-coverage-trace); owner authorized the reviewed V1 work sequence without requesting a scope change. | Completed |
| T00.01b | Confirm task boundaries, dependencies and safe parallel work before creating the execution backlog. | PO | K2 | After T00.01a and Architect opinion; [approved priorities and dependencies](plan.md#decisions-and-sequencing) recorded in the main register. | Completed |
| T00.01-D1 | Freeze the documentation candidate and collect targeted checks. | Developer | K1, K2 | T00.01a, T00.01b; fixed SHA and applicable local evidence. Branch `docs/80-review-task-register`, worktree `codomain-80`. | In progress |
| T00.01-D2 | Review the fixed documentation candidate. | Reviewer | K1, K2 | D1; candidate-specific review and architectural assessment. | Waiting |
| T00.01-D3 | Establish full-build or artifact evidence. | Developer | K1, K2 | D2; full build or justified non-applicability for the same candidate. | Waiting |
| T00.01-D4 | Independently verify the candidate and approve progression to CI. | Tester | K1, K2 | D3; criterion results and pre-CI approval, where applicable. | Waiting |
| T00.01-D5 | Run applicable CI. | Developer | K1, K2 | D4; applicable CI runs or justified non-applicability. | Waiting |
| T00.01-D5a | Finalize independent verification. | Tester | K1, K2 | D5; final criterion-level evidence for the fixed candidate. | Waiting |
| T00.01-D6 | Assess feature-level delivery evidence. | QA | K1, K2 | D5a; QA PASS for the same candidate. | Waiting |
| T00.01-D7 | Decide final acceptance. | PO | K1, K2 | D6; acceptance rationale and accepted SHA recorded. | Waiting |
| T00.01-D8 | Deliver and verify resource closure. | Developer | K1, K2 | D7; authorized delivery to `develop`, issue disposition and cleanup evidence. PO verifies closure after handoff. | Waiting |

**Progress: 2/11 leaf tasks completed.** Both owner-review leaves are complete. Candidate and delivery evidence remain open; T00.02 remains blocked.

Dependency for delivery if a PR is pursued: fixed documentation candidate and targeted checks → Reviewer → full build or justified non-applicability → independent Tester pre-approval → applicable CI → Tester final → QA → PO acceptance → authorized delivery and resource closure.

The PO mirrors active work to Beads after recording task status. Future main tasks retain their existing register rows until their prerequisites are met.
