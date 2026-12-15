# F-049 · T09.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #153](https://github.com/yildizib/codomain/issues/153)

Beads `codomain-ctk`. Implemented on verified `develop` at `e1ecb5e08818aaee0e0597796fefbee0927f8557`.

2/2 leaf tasks accepted.

## Final acceptance

- [Implementation PR #155](https://github.com/yildizib/codomain/pull/155) merged as `52066b2be6a3e1a82804f1ddc88a9729888c465a`. Its tree matched verified head `a5edeb60c6197908b345a36aba55027d9a451718`; all four [CI jobs](https://github.com/yildizib/codomain/actions/runs/49633669724) passed.
- Build, typecheck, lint, formatting, boundaries, generated contracts, dependency audit, links and whitespace passed. The full suite passed 203 tests and covered 181/207 changed executable production lines (87.43961352657004%). The separate single-agent verification pass ran 44 targeted tests.
- **K1 and K2:** Fixed-head run `codomain-check-3ac361d19ce84dc8854fe7651ec53ca6` verified direct and retained publication, fixed live bytes, fresh preview issuance, rollback, idempotency and unpublishing against real Caddy responses. PostgreSQL verified that an explicit save-before-rollback cannot evict its target. Retained publication and rollback without replacement preserved the current draft.
- **K3:** The PostgreSQL fixture interrupted capture and publication independently. After interrupted publication it checked the prior selection, prior site state, selected preview and draft. Android Chrome `159.0.8154.58` requested a fresh preview, explicitly published, rendered verified bytes and confirmed taking the site offline.
- Disposable cleanup passed and the run-owned Android emulator was stopped.
