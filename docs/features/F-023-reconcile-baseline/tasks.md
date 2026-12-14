# F-023 · T00.02 — Task checklist

[Plan](plan.md) · [Delivery record](delivery-record.md) · [Main register](../../tasks.md)

## Original checklist

- [ ] **T00.02 — Reconcile the approved baseline.** After T00.01. [#78](https://github.com/yildizib/codomain/issues/78) · `codomain-jqs` · **Paused**.
  - [ ] **T00.02a** Review the pending documentation edits against decisions 00.001–00.261 and amendments K01–K20.
  - [ ] **T00.02b** Synchronize the approved amendments and handoff in project memory. Verify decision references, links, whitespace and the dependency graph.

The original baseline leaves T00.02a and T00.02b remain unaccepted (0/2). The locally approved documentation migration is tracked separately below; these steps are not additions to the legacy roadmap inventory.

## Documentation migration

| ID | Work | Owner | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| PREP | Verify actual-worktree tools and safe rename method (K3) | Developer | Verified execution PO handoff | [Tool and case-hop evidence](delivery-record.md#evidence-and-open-items) | Completed |
| DESIGN | Assess migration boundaries and preservation approach (K1–K3) | Architect | PREP | [Architecture decision](plan.md#architecture-decision) | Completed |
| MIGRATE | Transform and check documentation in the primary checkout on `docs/78-reconcile-v1-decisions` (K1–K3) | Developer | DESIGN | [Local inventory and preservation evidence](delivery-record.md#evidence-and-open-items) | Completed |
| FREEZE | Freeze authorized delivery candidate | Developer | MIGRATE and owner authorization | Git revision and scoped changes | In progress |
| REVIEW | Review the fixed candidate | Reviewer | FREEZE | Candidate-specific PASS and architectural assessment | Waiting |
| BUILD | Verify full build applicability | Developer | REVIEW | Full build artifact or no-build rationale | Waiting |
| TEST | Independently verify the candidate and CI applicability | Tester | BUILD | Criterion-level local results and CI disposition | Waiting |
| QA | Assess feature-level evidence | QA | TEST | Candidate-specific QA PASS | Waiting |
| ACCEPT | Record local decision and resource disposition | Execution PO | QA | Acceptance rationale, candidate ID and retained resources | Waiting |
