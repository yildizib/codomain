# F-027 · T02.02 — Engineering and delivery gates

[Main register](../../tasks.md#phase-02--engineering-standards-and-quality) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #86](https://github.com/yildizib/codomain/issues/86) · `codomain-1bs`

Developers need one approved set of gates before application code exists. This work collects rules that are already approved; it adds no new threshold. It shares one PR with [F-026](../F-026-pr-checks/plan.md).

| Criterion    | Required outcome                                                                                                                                                                   | Evidence owner and stage                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| K1 — T02.02a | The quality profile defines changed-line coverage, justified exclusions, dependency and SQL restrictions, cleanup evidence and review requirements. Each gate links to its source. | Architect drafts; Reviewer verifies the fixed candidate.                                                    |
| K2 — T02.02a | Each gate names who runs it, the recorded evidence and what it blocks, and whether CI enforces it now or a named later task introduces it.                                         | Architect drafts; Reviewer and Tester verify the fixed candidate.                                           |
| K3 — T02.02b | The owner reviews the product, architecture and standards together and records an approval or a list of changes.                                                                   | PO with the owner, after the Phase 02 PR merges.                                                            |
| K4 — T02.02b | Approved M1 and M2 tasks and subtasks are in Beads with explicit blockers and links, and the ready queue matches the register.                                                     | PO writes after K3; a separate read-only pass verifies the mirror under the approved single-agent workflow. |

Out of scope: new numeric thresholds, application tooling (F-028) and Beads records for phases after M2.

## Decisions

- **Owner, 2026-12-15.** Map only M1 and M2 to Beads now. Map later milestones when their turn comes.
- **PO, 2026-12-15.** T02.02b follows the merge, because the owner reviews the merged baseline. F-027 stays open until K3 and K4 pass, and the next PR records the result.
- **Resolved in F-028 under the owner's autonomous delivery direction.** High and critical dependency vulnerabilities block merge; lower-severity findings are reported. An unavailable or invalid audit blocks merge.
