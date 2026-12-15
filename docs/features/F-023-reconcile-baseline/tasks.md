# F-023 · T00.02 — Task checklist

[Plan](plan.md) · [Delivery record](delivery-record.md) · [Main register](../../tasks.md)

## Original checklist

- [x] **T00.02 — Reconcile the approved baseline.** After delivered T00.01. [#82](https://github.com/yildizib/codomain/issues/82) · `codomain-jqs` · **Completed**.
  - [x] **T00.02a** Review the pending documentation edits against decisions 00.001–00.261 and amendments K01–K20.
  - [x] **T00.02b** Synchronize the approved amendments and handoff in project memory. Verify decision references, links, whitespace and the dependency graph.

| Task | Owner | Criterion | Dependency and completion evidence | Status |
| --- | --- | --- | --- | --- |
| T00.02a | Developer | K1 | [Decision trace](decision-trace.md): 261 unique base decisions and 20 amendments, each with its source, destination section and disposition. K11–K20 predecessors are cited as context only. | Completed |
| T00.02b | PO | K2 | The task-graph review found no cycle. The Phase 03 gate for Phase 12 and the separate production authorization are explicit. Project memory records the approved amendments, process revision and model profile. | Completed |
| T00.02-D1 | Developer | K1, K2 | Close the trace gaps 00.107, 00.109, 00.122, 00.144 and 00.156 from approved source wording. Record the final F-022 state and complete the historical #78 rows. Ignore `.DS_Store`. Freeze the candidate after documentation checks pass: inventory, exact-case links and anchors, GFM rendering, whitespace and Gitleaks. Beads `codomain-jqs.1`. | Completed |
| T00.02-D2 | Reviewer | K1, K2 | D1; independent review of the fixed SHA, including architectural alignment. Beads `codomain-jqs.2`. | Completed |
| T00.02-D3 | PO, then Developer | K1, K2 | D2; PO acceptance, then PR, squash merge, closure of #82 and verified local and remote cleanup. Beads `codomain-jqs.3`. | Completed |

**Progress: 5/5 leaf tasks completed.** See the [final acceptance](delivery-record.md#final-acceptance-and-closure--issue-82). Delivery follows the owner-approved [documentation-only delivery gate](../../quality-profile.md#documentation-only-delivery-gate) from 2026-12-15. The PR records the candidate SHA. Gap-closure history: the mapping was split into five source-note ranges after two stalled assignments. Narrow follow-ups resolved the partial rows; six required only cross-document citations, and 00.026, 00.037, 00.086, 00.089 and 00.172 needed wording that the approved sources already contained. No owner decision or behavior change was required. The historical #78 documentation migration is tracked separately below.

Reopened: T00.02a and T00.02-D1 on `dfe311c213d9e43a100860b6e4f3810ac8e37fd1`. The review failed: nine amendment rows (00.196, 00.212, 00.225, 00.232, 00.247, 00.249–00.251, 00.256) still had pending precedence checks, and the trace header named an unfrozen candidate. Closed after `7db3ee7` completed the precedence checks and `bbbba77` compared the 62 section-only rows in 00.191–00.261 with their sources: 46 were covered and 16 needed wording from the approved decisions, now in the product specification. No conflict was found. Reopened T00.02-D1 on `7f1ae38b3db96d91cb7318f189a0c0705ca6b41a`: the product text made GitHub-hosted runners mandatory, beyond the owner decision. The sentence now states only that CI never runs on the production VPS, with its source recorded; closed on `fb0e224ef4060319f32ce2deec0a8bd074fdb7e7`.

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
