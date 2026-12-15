# F-023 · T00.02 — Baseline reconciliation

[Main register](../../tasks.md) · [Quality profile, V1](../../quality-profile.md) · [Task checklist](tasks.md) · [Delivery record](delivery-record.md) · [Decision trace](decision-trace.md) · [Issue #82](https://github.com/yildizib/codomain/issues/82) · `codomain-jqs`

## Remaining baseline reconciliation — issue #82

The owner needs the approved V1 decisions and task dependencies to agree across the product, architecture, roadmap and project memory before Phase 01 starts. T00.01 was delivered in [PR #81](https://github.com/yildizib/codomain/pull/81). This continuation covers the two original leaves; the #78 documentation migration below is historical.

| Criterion | Required outcome | Evidence owner, environment and stage |
| --- | --- | --- |
| K1 — T00.02a | Reconcile decisions 00.001–00.261 and amendments K01–K20 against current documents. Where an amendment supersedes a decision, preserve its provenance and record any unresolved conflict for the owner. | Developer source-to-document inventory in the isolated worktree; Reviewer and independent Tester verify the fixed candidate. |
| K2 — T00.02b | Keep approved amendments and the handoff aligned in the project memory. Verify decision links, anchors, whitespace and the task graph, including the Phase 12 overlap and separate production authorization. | PO verifies the memory record; Developer produces local checks and Tester verifies the candidate's trace and dependencies. |

Do not infer a product change from missing or conflicting evidence. Preserve the source and ask the owner to resolve conflicts that would change behavior. Keep implementation, CI configuration and release out of scope. The [quality profile](../../quality-profile.md) governs checks; the #78 exception does not transfer. A candidate must retain the ordered review, build, Tester, applicable CI, QA and acceptance gates.

**Architect opinion and PO decision:** Create one trace inventory with the source ID, destination section, applicable amendment and disposition for every decision. An explicit amendment takes precedence over the older decision it changes; retain the old rationale and the link to the amendment. Escalate unresolved behavior conflicts. The existing [architecture](../../architecture.md) is a reconciliation source. Review the architecture index and ADR layout in F-024; this documentation reconciliation adopts no new architectural decision.

Compare the task graph against the approved source, reporting missing nodes, edges and cycles. Verify the Phase 12 preparation exception, its recovery prerequisites and the separate production authorization. Complete the memory reconciliation after the source-to-document mapping. Record exact-case links and anchors, GFM rendering, whitespace, scoped security checks, and any unavailable required evidence on the fixed candidate.

## Historical documentation migration — issue #78

The owner needed a locally usable V1 roadmap and work register that adopted Engineering Skills Lab while preserving the approved product and delivery baseline. The owner separately approved this documentation migration before the T00.01 register review.

| Criterion | Required result | Evidence owner and stage |
| --- | --- | --- |
| K1 | AGENTS.md has 20–30 lines, retains the project rules (including G01–G05 and TypeORM-only persistence), and refers to Engineering Skills Lab for generic procedures. The quality profile retains project check requirements. Retire the superseded workflow and quality guides. | Developer local diff and link checks; Reviewer and Tester local candidate verification. |
| K2 | The lowercase roadmap gives each phase a goal, exit and dependencies and links to the corresponding register heading. The register has 46 visible parent rows with stable T IDs. Preserve the two F-023 leaf descriptions in its checklist and the other 91 verbatim with stable IDs in compact deferred detail in the register. The parent row is the only displayed status for deferred work. Reserve F-022–F-067 in source order; prepare a work folder only when its work starts. Only F-023 gets a plan, checklist and delivery record now. | Developer source-to-candidate inventory and dependency comparison; Reviewer and Tester local candidate verification. |
| K3 | The 261 baseline decisions and amendments K01–K20 remain traceable; the lean roadmap retains a short index of all D01–D25 and their targets. Trim repetitive procedures without changing product or architecture decisions. Relative links and anchors resolve with exact casing; whitespace is clean. A rename on a case-insensitive checkout must preserve pending edits and be representable in Git. | Developer local case, link, whitespace and decision comparison; Reviewer and Tester local candidate verification. |

Use the current task branch and working copy; preserve pending tracked and untracked owner changes. Stop after the local documentation changes and checks for explicit owner approval. The owner identified the archived restart and these docs as the scope of a future #78 delivery to `develop`; staging, commit, push, PR, CI, merge, closure and cleanup are held. Product implementation, CI setup and bulk issue creation are outside this migration. If a conflict or missing source prevents preservation, retain the source and record the affected criterion as pending.

## Architecture decision

On 2026-12-15 the Architect recommended a documentation-only migration, preserving the original wording before transforming or moving records. The PO approved this approach. No architecture decision or ADR changes. Preserve the split between phase 12's infrastructure start after phase 03 and closure with phase 09 serving and phase 11 administration evidence. Compare source and candidate inventories, decision mappings, phase dependencies, exact filename casing, Markdown links and whitespace, including previously untracked files and deferred comments. For #78, the owner approved a one-time exception to GitHub CI; clarify server CI/CD placement in a later plan without changing K19 or future project requirements.

Freeze the scoped Git revision; formal review, independent testing, QA and acceptance follow their ordered gates. Documentation checks apply; no application build, test or executable line coverage applies to the documentation-only changes. The owner approved a one-time no-GitHub-CI exception for #78; clarify server CI/CD placement in a later plan and retain K19 and future project requirements unless separately decided.
