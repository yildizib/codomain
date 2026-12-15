# F-023 · T00.02 — Task checklist

[Plan](plan.md) · [Delivery record](delivery-record.md) · [Main register](../../tasks.md)

## Original checklist

- [ ] **T00.02 — Reconcile the approved baseline.** After delivered T00.01. [#82](https://github.com/yildizib/codomain/issues/82) · `codomain-jqs` · **In progress**.
  - [ ] **T00.02a** Review the pending documentation edits against decisions 00.001–00.261 and amendments K01–K20.
  - [ ] **T00.02b** Synchronize the approved amendments and handoff in project memory. Verify decision references, links, whitespace and the dependency graph.

| Task | Owner | Criterion | Dependency and completion evidence | Status |
| --- | --- | --- | --- | --- |
| T00.02a | Developer | K1 | Combine the five source inventories and amendment evidence into the lasting trace. Retain exact citations and unresolved dispositions. Worktree `codomain-82-reconcile-approved-baseline`, branch `docs/82-reconcile-approved-baseline`. | In progress |
| T00.02b | PO | K2 | The task graph review and memory reconciliation provide planning evidence. The fixed candidate still needs link, rendering, whitespace, security and dependency checks. | In progress |

The PO verified that the five inventory slices contain exactly 261 unique IDs covering 00.001–00.261. The separate amendment audit mapped 20/20 amendments to source and destination sections. T00.02a remains open for the partial dispositions and amendment provenance. Recheck those narrowly across all relevant documents before proposing edits; no overlap with completed inventory work. The graph review found no cycle and confirmed separate production authorization. The roadmap now states the already-approved Phase 03 gate for Phase 12. Candidate link, anchor, render and whitespace evidence is still pending.

The first 00.001–00.093 assignment ended without an inventory or repository writes. The PO split the unfinished range at its source-note boundary into 00.001–00.051 and 00.052–00.093, with separate read-only evidence owners. This does not change the criterion or count partial mapping as acceptance.

The first 00.094–00.190 assignment delivered a 97-ID register without verifying exact destinations. The PO split the remaining verification by source note into 00.094–00.145 and 00.146–00.190. Placeholder rows do not count as mapped decisions.

Final wording review found explicit documentation for all eight queried traffic, SEO, redirect and delivery decisions (00.104, 00.106, 00.108, 00.120, 00.144, 00.150–00.152). Real delivery checks for Range responses, compression and revalidation remain in the existing runtime verification gate. The access and recovery review found six cross-document matches (00.163, 00.166, 00.168, 00.178, 00.179 and 00.186); the architecture now makes the existing shared Dashboard mutation policy explicit (00.172). The K11–K20 provenance supplement found no explicit predecessor ID in the amendment note. Related decisions may be cited as context, but must not be labeled superseded without explicit evidence.

| T00.02-D1 | Developer | K1, K2 | Close the five remaining trace gaps (00.107, 00.109, 00.122, 00.144, 00.156) using approved source wording. Persist F-022 acceptance and closure evidence in its repository records and mark the historical #78 steps completed. Ignore `.DS_Store`, then freeze one candidate with documentation checks. Beads `codomain-jqs.1`. | In progress |
| T00.02-D2 | Reviewer | K1, K2 | Independent review of the fixed SHA, including architectural alignment. | Waiting |
| T00.02-D3 | PO, then Developer | K1, K2 | PO acceptance; PR, squash merge, closure of #82 and verified local and remote cleanup. | Waiting |

**Progress: 0/5 leaf tasks completed.** The owner approved the [documentation-only delivery gate](../../quality-profile.md#documentation-only-delivery-gate) on 2026-12-15. The historical #78 documentation migration is tracked separately below.

## Documentation migration

| ID | Work | Owner | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| PREP | Verify actual-worktree tools and safe rename method (K3) | Developer | Verified execution PO handoff | [Tool and case-hop evidence](delivery-record.md#evidence-and-open-items) | Completed |
| DESIGN | Assess migration boundaries and preservation approach (K1–K3) | Architect | PREP | [Architecture decision](plan.md#architecture-decision) | Completed |
| MIGRATE | Transform and check documentation in the primary checkout on `docs/78-reconcile-v1-decisions` (K1–K3) | Developer | DESIGN | [Local inventory and preservation evidence](delivery-record.md#evidence-and-open-items) | Completed |
| FREEZE | Freeze authorized delivery candidate | Developer | MIGRATE and owner authorization | Git revision and scoped changes | Completed |
| REVIEW | Review the fixed candidate | Reviewer | FREEZE | PR #79 merged as df87962 | Completed |
| BUILD | Verify full build applicability | Developer | REVIEW | PR #79 merged as df87962 | Completed |
| TEST | Independently verify the candidate and CI applicability | Tester | BUILD | PR #79 merged as df87962 | Completed |
| QA | Assess feature-level evidence | QA | TEST | PR #79 merged as df87962 | Completed |
| ACCEPT | Record local decision and resource disposition | Execution PO | QA | PR #79 merged as df87962 | Completed |
