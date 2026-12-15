# F-049 · T09.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #153](https://github.com/yildizib/codomain/issues/153)

Beads `codomain-ctk`. Implemented on verified `develop` at `e1ecb5e08818aaee0e0597796fefbee0927f8557`.

Development run `codomain-check-e461d2e2ae4a4380b798209164d858fd` verified direct and retained publication, rollback, idempotency and unpublishing against real Caddy responses. The PostgreSQL fixture interrupted the publication transaction after the live selection and preview change and verified both were rolled back. Disposable cleanup passed. Fixed-head CI and Android acceptance are pending.
