# F-023 · T00.02 — Baseline reconciliation

[Main register](../../tasks.md) · [Quality profile](../../quality-profile.md) · [Current issue #82](https://github.com/yildizib/codomain/issues/82) · [Historical issue #78](https://github.com/yildizib/codomain/issues/78) · `codomain-jqs`

## Final acceptance and closure — issue #82

2026-12-15 · The PO accepted `fb0e224ef4060319f32ce2deec0a8bd074fdb7e7` under the [documentation-only delivery gate](../../quality-profile.md#documentation-only-delivery-gate). [PR #83](https://github.com/yildizib/codomain/pull/83) was squash-merged into `develop` as `5b080714f58dc1896ed7a1e90e2c584a1a279f50`; the merged tree equals the accepted tree. #82 is closed. **5/5 leaf tasks completed.**

| Criterion | Result | Evidence                                                                                                                                                                                 |
| --------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1        | PASS   | [Decision trace](decision-trace.md): 261 decisions and 20 amendments. The independent review compared 17 product wording rows, 9 precedence rows and 25 sampled rows with their sources. |
| K2        | PASS   | Links and anchors, GFM rendering, whitespace and Gitleaks passed on the accepted commit. The Phase 12 gate and the separate production authorization are explicit.                       |

Earlier candidates failed review and were corrected: `dfe311c` (nine pending precedence rows and the trace header) and `7f1ae38` (one sentence stated CI placement more strictly than decided). No CI ran, because no PR workflow exists before Phase 02. The architecture assessment found no contract or ADR change.

Cleanup: the remote task branch is deleted and the primary `develop` is fast-forwarded. The local worktree and branch are retained while a shared tool service uses the directory.

## Historical documentation migration handoff

2026-12-15 · Documentation migration in progress; product implementation blocked on T00.01 owner register review · 0/2 original subtasks accepted. OpenCode session metadata verified `openai/gpt-6.2-sol` with `medium` effort and the incoming Execution PO explicitly took sole ownership. The approved profile matches the project memory note. Tool preparation, architecture opinion, case-hop and register migration are complete. Next: review the scoped local commit in `docs/78-reconcile-v1-decisions`. No PR recorded.

The owner requested Engineering Skills Lab adoption. The starting roadmap and inventory were `docs/PLAN.md` and `docs/TASKS.md`. Migrate to lowercase files and retain the 46 parent IDs and 93 leaf IDs and their text. The owner superseded the initial folder-scaffolding direction: only active F-023 gets its three work files now. Preserve the other 91 leaf descriptions verbatim as compact deferred detail in the register; create their work folders when the work starts. Reserve F-001–F-021 for the archived roadmap. Keep G01–G05 in AGENTS.md, replace generic procedures with Lab references and keep project checks in the quality profile. Verify 261 decision references, K01–K20, D01–D25, links, dependency order and inventory. Product implementation remains blocked.

OpenCode listed all six skills and commands after project installation and explicit local skills configuration. The owner selected Sol medium for both PO stages, Terra medium for Architect and Reviewer, Luna low for the other three specialists. See the profile for IDs. The initial setup session was Astra. Verify actual profiles before assigning specialists.

For #78 targeting `develop`, the owner granted the PO authority over local branches/worktrees, commits, issues, pushes, PRs, CI, merge, issue closure and resource cleanup subject to project gates. Delegate Git writes to Developer. This does not authorize production, changing protected history or bypassing checks. The owner approved a one-time no-GitHub-CI exception for #78; clarify server CI/CD placement in a later plan. Retain K19 and future project requirements unless separately decided. No acceptance or publication is recorded.

The owner confirmed the archived restart and simplified docs as the #78 delivery scope. The owner approved a one-time no-GitHub-CI exception for #78 and said server CI/CD placement should be clarified in a later plan; this does not change K19 or future project requirements. The local specialists stopped writing and the main PO owns GitHub records and delivery. Next: review the scoped commit and obtain independent evidence. Share the next ordered plan after delivery and await approval before starting it. The [migration plan](plan.md) and [checklist](tasks.md) track this work separately from product implementation.

## Acceptance of the documentation migration — issue #78

The PO accepted the documentation migration at `6ccf898550735cbd7a949fb794614d664d9d05bb` after Reviewer, Tester and QA reported PASS for that commit. Independent checks covered Markdown rendering, links and anchors, the decision and task inventories and an acyclic dependency graph. Application checks did not apply. The owner waived GitHub CI for #78 only.

[PR #79](https://github.com/yildizib/codomain/pull/79) was squash-merged into `develop` as `df87962455e4821e6736d78b186d5e252aafe50f`; the merged tree matches the accepted candidate, and [issue #78](https://github.com/yildizib/codomain/issues/78) is closed. The remote task branch and the temporary local archive branch were removed after verification. Production was not touched.

## Evidence and open items

### FREEZE — 2026-12-15

- Candidate base is the local restart `b7c52c704fbb64a6210948ca83534cca8e90d4a6` (`Restart Codomain from the product vision`). Verified with `git merge-base --is-ancestor b2861d8 HEAD` (exit 0): `origin/develop` (`b2861d8`) is an ancestor. The restart itself remains in history.
- The archived-file deletion delta is intentional: the candidate preserves the restart-era baseline and its documentation, rather than reintroducing files removed by that restart. Restarting from `origin/develop` would instead restore the legacy files and is not the approved candidate.
- The owner approved a one-time exception to the planned GitHub CI requirement for issue #78; no GitHub CI is being added or bypassed for this delivery. The `develop` branch was inspected read-only and has no branch protection or rulesets (`[]`). Clarify CI/CD placement with the owner in a later plan; K19 and existing project CI/CD requirements remain in force for future phases unless separately changed.
- `/opt/homebrew/bin/pandoc` 3.11 rendered the nine scoped Markdown files as GFM to HTML5 successfully. This verifies rendering, not link/anchor resolution.
- Application build/tests and executable-line coverage are not applicable to this documentation-only candidate. No GitHub CI was run under the one-time owner approval; independent link/anchor verification remains open.
- For any restart or service restart, remove obsolete generated/restart state only after its replacement is confirmed healthy, retain recoverable data and safeguards, and stop if uncertain.

- F-023/MIGRATE handoff: Developer verified 46 parent IDs, 93 leaf IDs and descriptions, 261 decision references, K01–K20, D01–D25, 15 phases and 101 relative links and anchors. No whitespace findings. The checks covered the unstaged local result; fixed-candidate checks remain open. The Developer confirmed all writers stopped before transfer.

- Beads startup lookup found the existing `codomain-jqs` blocked and keyed by the GitHub issue URL; no exact `lab:F-023/T00.02` record was found. The CLI also reported an incomplete embedded database directory while returning results. Preserve the existing record and its issue reference. Execution PO owns reconciliation after tool preparation; no duplicate or bulk records.
- F-023/PREP, 2026-12-15: OpenCode API verified Developer `openai/gpt-6-luna` / `low`. Developer used `git check-ignore --no-index` and `git ls-files --stage` to verify shared-tool ignores and no tracked local data, `ctx_execute` to confirm the checkout path, Basic Memory to read the approved note, `rtk gain -p` for measured RTK activity, `bd where` and `bd show codomain-jqs` for read-only Beads access, Guard doctor/discover and `ccusage opencode daily --offline`. Serena activation remained unverified; local repository search worked. The case-insensitive disposable Git fixture matched all four pre-/post-hop hashes for one edited tracked and three untracked documents. The fixture was removed. Developer stopped without any writes to the working copy.
- F-023/DESIGN, 2026-12-15: OpenCode API verified Architect `openai/gpt-6.1-terra` / `medium`. The Architect recommended proceeding docs-only with exact source comparison and explicit phase 12 start and closure gates; no ADR needed. See the [architecture decision](plan.md#architecture-decision). Architect stopped without edits. Candidate, independent checks and QA are pending.
- F-023/MIGRATE, first attempt: Developer retained an exact scoped Markdown snapshot and SHA-256 inventory in `f023-docs-source-20261214T215603Z/` under the local OpenCode scratch directory. The Developer reported no checkout writes. Source-reading limits prevented the combined attempt; proceed in smaller, mechanically verifiable steps using the retained local snapshot.
- F-023/MIGRATE, checkpoint A: Developer completed the four case-hop renames, checked pre-edit hashes, and compared the register and local checklist with the source: 46 parent rows, 91 deferred leaves and two F-023 leaves, with zero ID or text discrepancies. No staging or commit; the current index still names the original tracked `docs/PRODUCT.md`.
- F-023/REMOTE-PREP, before the hold: read-only `git ls-remote` confirmed `develop-old` at `a0c6cf0a97339c2c092bd6244211de26cf4a64f1` and `develop` at `b2861d8c0188a50014982d53046331ce7538ba99`; no task branch ref returned. GitHub #78 was open and no task PR was listed. Restart ancestry and file counts, merge methods and required checks remain unverified. No fetch or remote write.
