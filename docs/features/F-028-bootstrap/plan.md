# F-028 · T03.01 — Application foundation

[Issue #90](https://github.com/yildizib/codomain/issues/90) · `codomain-olm` · [Checklist](tasks.md) · [Quality profile](../../quality-profile.md)

Maintainers need four independently buildable processes before infrastructure or identity work. Follow the [runtime topology](../../architecture.md#1-runtime-topology) and [source boundaries](../../architecture.md#2-code-boundaries). Only introduce shared modules with real consumers.

| Criterion | Local and PR evidence                                                                                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1        | Frozen pnpm installation, one lockfile, strict type checks and separate production builds for Web, API, MCP and Worker.                            |
| K2        | Exercise startup and shutdown with isolated inputs. Reject invalid ports. No business routes or infrastructure dependencies yet.                   |
| K3        | Run ESLint, formatting, tests, changed-line coverage and dependency audit. Demonstrate failing imports and hand-written SQL, including migrations. |

The single-agent workflow requires a separate verification pass and green mandatory CI for the fixed candidate. High and critical dependency advisories block merge; lower severities are reported. An unavailable or invalid audit blocks merge.
