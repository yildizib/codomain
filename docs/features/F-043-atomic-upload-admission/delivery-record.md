# F-043 · T07.02 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #135](https://github.com/yildizib/codomain/issues/135)

Beads `codomain-9pq`; branch `feat/135-atomic-upload-admission` is based on verified `develop` at `807a7606bcdaf7c3f5a95e76d768390201088e53`.

The candidate validates manifests through `upload_preflight`, records token-bound reservations, pins verified owner blobs and leaves the draft unchanged. The first-transfer and no-transfer commit events use the same guarded transition with distinct admission conditions. The transition is exercised directly in PostgreSQL; actual transfer and scanner execution follow in F-044.

Local build, typecheck and 143 tests passed, covering 199/233 changed executable production lines (85.4077%). Development run `codomain-check-0be524d7d70e4a13a3096ecef738ae86` passed PostgreSQL and TLS MCP admission, with disposable service cleanup verified. Fixed-head CI and acceptance are pending.
