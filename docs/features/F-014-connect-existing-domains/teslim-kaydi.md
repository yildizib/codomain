# Delivery record · F-014

**Item:** Connect existing domains · **Phase:** 4 · **Status:** Sürüyor · [Issue #46](https://github.com/yildizib/codomain/issues/46)
**Product Owner:** primary agent · [Main task](../../TASKS.md#phase-4) · [Scope](plan.md) · [Tasks](tasks.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Capture domain source, ownership, paid access and declared wildcard routing. | Pending | UNKNOWN |
| K2 | Provide the DNS record and target and verify control of the full hostname. | Pending | UNKNOWN |
| K3 | Attach a verified hostname to an existing site while preserving existing publications. | Pending | UNKNOWN |
| K4 | Exercise correct and missing DNS and verify pending onboarding leaves existing addresses serving. | Pending | UNKNOWN |

## Current handoff

2026-12-04 · Planned for Phase 4. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-014/T1 once the listed prerequisites are satisfied. PO and Architect settle wildcard DNS behavior and hostname-membership approval semantics with F-016 before activating linked addresses. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-10 · Progress: 0 / 10 leaf tasks complete. Phase 3 integrated. PO approved scoped operator entitlement, exact proof-first pending claims, and nonserving verified attachment. Architect records ADR-0015 on `codex/feature/connect-existing-domains-46`, `.worktrees/f-014` from `9bf23172cf63c7e5aa2b4fdb67ac632851c27e94`. External purchase, payment and TLS operations stay outside F-014.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. [ADR-0015](../../architecture/adr/0015-existing-custom-domain-proof-and-pending-attachment.md) accepted. Developer `f014_developer` owns T1–T4 in the assigned worktree.

2026-12-10 · Progress: 5 / 10 leaf tasks complete. Developer reports full integrated local verification and receives the frozen candidate for Reviewer and Architect before independent acceptance.

## Developer evidence

Build, lint and format passed; sequential full package 36 PASS, zero failures, one opt-in real ClamAV skip. Targeted c8 seven cases passed; reproducible changed executable AST-start mapping 91/112 (81.25%). Exact synthetic DNS proof, populated migration, real dashboard/MCP request/unavailable paths, entitlement recheck, proof-first global uniqueness, Pending/nonserving and removed tombstone were exercised. Existing same-site platform HTTP served the same bytes before and after attachment, with approvals and selected version unchanged. Static Compose validation published only Caddy 80/443. External DNS/HTTPS and provider/payment processes remain separate.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Pending |
| Accepted commit and criterion results | Pending |
| Independent Tester and Reviewer reports | Pending |
| Product Owner decision, rationale and closure | Pending |
