# F-028 · T03.01 — Delivery

## Current handoff note

2026-12-15 · 2/2 complete. [PR #91](https://github.com/yildizib/codomain/pull/91) merged into `develop`; [issue #90](https://github.com/yildizib/codomain/issues/90) closed. Continue with [local infrastructure](../F-029-local-infrastructure/plan.md).

## Final acceptance

Accepted candidate `b7b0e11993e5cde311508c522abf61f5c2d053b9`; squash-merged as `2a19717f4ad750958211cd4c52944e73164d226a` with the same tree. K1–K3 passed in the [required CI run](https://github.com/yildizib/codomain/actions/runs/49519459132) and the separate single-agent verification pass: four builds, production entry-point smoke checks, 26 tests, 29/29 changed executable production lines and no dependency or secret findings. Negative examples exercise forbidden imports, hand-written SQL and blocking vulnerability severities.

Local `develop` advanced fast-forward only. The verified local and remote delivery branches were removed. Work used the primary checkout; no F-028 worktree remained. No deployment.

## Local verification

- Install: `pnpm install --frozen-lockfile` from the root. Build in dependency order with `pnpm build`, or independently with `pnpm --filter @codomain/web... build` (replace `web` with `api`, `mcp` or `worker`).
- Check types, lint, formatting, and boundaries with the corresponding root scripts. `pnpm test` writes the LCOV report; `pnpm check:coverage` compares the fixed candidate to the `develop` merge base. For pending changes, stage the relevant files and run `pnpm check:coverage origin/develop --index`.
- API and MCP bind only after validating `PORT` and release the listener when shut down. The Worker initializes a standalone NestJS context. It does not stay resident without a queue or other work; the queue lifecycle belongs to the project foundation tasks.
