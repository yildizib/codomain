# F-051 · T09.03 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #159](https://github.com/yildizib/codomain/issues/159)

Beads `codomain-voy`. Production delivery is unchanged.

## Crash-boundary probe

Disposable run `codomain-check-c014ad98e35142eaa34304468a93b423` confirmed 290 gzip body bytes durably while the response remained open and 581 bytes on normal completion. `SIGKILL` immediately before and after the second write produced the same journal (290 confirmed, 291 pending). The client received 290 bytes before the write and 581 bytes after the write. Cleanup passed.

The probe isolates the response writer and durable store; it does not measure Caddy's kernel buffers or claim physical client delivery can be committed atomically with PostgreSQL. It complements the F-032 Caddy observations, which showed normal encoded and Range totals but no recoverable completion record for a forced stop.

## Decision needed

No recovery rule based solely on the journal can determine whether those 291 bytes were served. Counting them as used can overcharge; dropping them can undercount and temporarily allow requests that would have exceeded the limit. The proposed policy is to report confirmed usage separately and hold one bounded unresolved chunk per interrupted transfer against admission until the UTC month ends. Do not label pending bytes as transferred or change the serving policy before this treatment is approved.
