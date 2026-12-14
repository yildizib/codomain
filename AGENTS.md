# Codomain

Discuss work with the owner in Turkish; write code, documentation and work items in English; localize user-facing text.
Use Engineering Skills Lab for generic agent roles and delivery procedures.
Start by checking `git status --short --branch` and relevant diffs; preserve user changes and read the relevant [task register](docs/tasks.md), [plan](docs/plan.md), [product](docs/product.md), [architecture](docs/architecture.md) and [quality profile](docs/quality-profile.md).
The approved V1 baseline is authoritative; surface unresolved behavior conflicts before changing behavior.
Keep changes small and cohesive; apply Clean Architecture, SOLID, KISS, DRY and YAGNI without speculative abstractions.
Use strict TypeScript, pnpm workspaces and one lockfile; validate inputs, narrow `unknown`, handle failures explicitly and redact sensitive context.
Keep the domain framework-free; share use cases across API, MCP and Worker. Web uses public contracts, never the database.
**Persistence:** PostgreSQL through TypeORM only, including migrations; no raw SQL. Preserve data and recovery paths; protect ownership, secrets, the last clean draft and live publication.
**G01 — Issue:** use `gh`; link the task to a GitHub issue, reuse existing issue/PR and Beads records, verify the `develop` base, and never reset local work.
**G04 — Branch:** branch from verified `develop` as `<type>/<issue-number>-<short-description>`; numeric issue, lowercase kebab-case description, no Beads ID. Never work directly on `develop` or `main`.
**G03 — PR:** use English Conventional Commit and PR title `type(scope): summary (#123)` with the issue number, PR base `develop`, `Refs #<issue>`, Beads ID, summary and evidence.
**G02 — Merge:** require the same reviewed head SHA, green required build/checks and reviews; squash into `develop` with the exact matching subject, verify the merge, and never bypass protections.
**G05 — Cleanup:** clean only run-owned resources after preserving evidence; verify the merge in `origin/develop`, branch-tip equality and ownership before non-force worktree/branch cleanup; update local `develop` fast-forward-only, verify removals, and record outcomes and authorized issue closure (default branch `main`).
Create one task folder per main task and keep its plan, checklist and delivery evidence synchronized; never create folders for inactive work.
Keep permissions and ownership enforced server-side; propagate unexpected failures with useful context.
Review the actual diff; run and report applicable checks, results, skips and risks. Require 80% changed executable production-line coverage and independently test critical behavior.
Preserve diagnostics before cleanup; never delete another run’s resources or user data.
Coordinate CI/CD with the owner. Production deployment requires explicit owner approval; merge does not authorize release.
