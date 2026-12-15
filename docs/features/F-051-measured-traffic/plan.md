# F-051 · T09.03 — Enforce measured traffic limits

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #159](https://github.com/yildizib/codomain/issues/159)

1. Identify the edge observation boundary and show what progress is durable while an encoded response remains open. Force interruption on both sides of the response write and compare durable state to observed bytes.
2. Preserve atomic UTC-month site and pool usage, the independent/shared/hybrid admission rules, and completion of already admitted transfers.
3. Verify durable accounting, disconnects, rollover, policy changes, top-ups, and neutral unavailability against real delivery. Do not infer crash durability from completed access logs.
