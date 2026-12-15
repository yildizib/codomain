# F-028 · T03.01 — Delivery

## Current handoff note

2026-12-15 · [Issue #90](https://github.com/yildizib/codomain/issues/90), base `7459528589a054d711c65b7f490cb5b703711c75`. The four entry points and checks are implemented. Complete fixed-candidate verification and CI before accepting the [quality gates](plan.md). The dependency audit severity remains an owner decision; the current audit is unfiltered and reports any finding.

## Final acceptance

Pending candidate verification and CI.

## Local verification

- Install: `pnpm install --frozen-lockfile` from the root. Build in dependency order with `pnpm build`, or independently with `pnpm --filter @codomain/web... build` (replace `web` with `api`, `mcp` or `worker`).
- Check types, lint, formatting, and boundaries with the corresponding root scripts. `pnpm test` writes the LCOV report; `pnpm check:coverage` compares the fixed candidate to the `develop` merge base. For pending changes, stage the relevant files and run `pnpm check:coverage origin/develop --index`.
- API and MCP bind only after validating `PORT` and release the listener when shut down. The Worker initializes a standalone NestJS context. It does not stay resident without a queue or other work; the queue lifecycle belongs to the project foundation tasks.
