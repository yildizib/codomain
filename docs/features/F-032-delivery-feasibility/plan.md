# F-032 · T03.05 — Caddy delivery feasibility

[Task register](../../tasks.md#phase-03--project-foundation) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #102](https://github.com/yildizib/codomain/issues/102) · `codomain-3cx`

Use the image pinned in local Compose and a disposable Caddy file server to test how the access logger reports body bytes. Compare compressed, Range and conditional responses with the actual client payload. Hold a partial transfer while two peers complete, disconnect it, and kill and restart Caddy with another response in flight.

Compare when accounting becomes observable with the next admission. Record the capabilities and gaps for T09.03 against the [V1 accounting boundary](../../architecture.md#accounting-boundary). Keep the fixture separate from real application traffic and do not select or implement production metering.
