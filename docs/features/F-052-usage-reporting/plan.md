# F-052 · T09.04 — Report usage and demonstrate the publishing journey

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #163](https://github.com/yildizib/codomain/issues/163)

1. Capture stable account, site and surface attribution in customer delivery. Preserve confirmed encoded traffic, count requests and count successful server-served HTML views only when eligible. Exclude identifiable bots from page views and avoid storing raw visitor identifiers.
2. Build independent 15-minute report refresh and UTC rollups. Retain hourly data for 30 days and daily/monthly data for 12 months. Verify period and surface breakdowns, freshness, idempotent reruns and historical usage across policy changes.
3. Expose owned site and account usage through the Dashboard and MCP using shared usage queries. Verify authorization, site and pool allowance/overage, applicable threshold events and localized output. Keep the shared notification-center delivery work in F-054.
4. Connect a real assistant to a disposable local stack and demonstrate continued editing between preview and publication, then rollback. Independently check the public URL and selected bytes in a browser. Physical device and real VPS/service acceptance is tracked by [#162](https://github.com/yildizib/codomain/issues/162).

## Accounting and failure boundaries

- Attribute delivery at the authorized resolver using stable IDs. A hostname rename must not split usage, and an unrecognized host or unauthorized private link must not produce attributed metrics.
- Count customer requests independently from page views. HEAD, 304, redirects, downloads, assets, errors and identifiable bots do not count as page views. Browser-only navigation emits no server observation.
- Use the cumulative confirmation delta for traffic reporting so retries and interrupted responses follow the same approved accounting rule as admission. Preserve the admission UTC period for late confirmations. Never infer historical surface totals from the F-051 site/month totals, which do not retain that breakdown.
- Keep report refresh and retention outside request admission. Verify that delayed or failed refresh does not unblock exhausted traffic and that a retry cannot double count a published report.
- The worker publishes pending hourly deltas and its freshness timestamp in one transaction, with a persisted lock and a UTC quarter-hour slot. A capture concurrent with publication stays pending if its counters changed after the refresh snapshot. Report readers see one consistent committed generation.
- Retain the trailing 30 UTC days of hourly buckets, daily buckets back to the corresponding UTC date 12 months earlier, and the current plus previous 11 UTC calendar months. Publish and retain day/month totals independently of hourly expiry. Keep an expired capture hour internally while a receipt can still confirm a late delta; never expose it as an expired hourly report.
- Record traffic thresholds against confirmed monthly bytes and the effective allowance including top-ups. Independent limits notify by site, pooled limits by account, and hybrid limits by both. Each 80/90/100 traffic threshold is recorded once per quota and UTC month; a zero-byte cap is already exhausted. Preserve the crossing snapshot rather than relabeling it after a top-up.
