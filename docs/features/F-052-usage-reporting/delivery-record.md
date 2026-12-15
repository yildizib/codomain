# F-052 · T09.04 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #163](https://github.com/yildizib/codomain/issues/163) · Beads `codomain-cmo`

Work started from verified `develop` at `8bd2333661a75d464171aa68a06954c7d6ff3bdc`, which includes F-051's local acceptance. F-051's confirmed traffic admission remains the enforcement source of truth. Physical Android and real environment evidence is tracked separately in [#162](https://github.com/yildizib/codomain/issues/162).

## Capture

- Authorized customer GET and HEAD requests are recorded once at origin admission, including quota denials. Unknown or unauthorized private hosts do not create attributed records. Hourly rows are keyed by account, stable site ID and live/draft/preview surface; no visitor headers or URLs are persisted.
- A completed 200 HTML GET received at the response writer counts as one page view unless it is an attachment or the user agent identifies a bot. The page view and receipt retirement are transactional. A partial or interrupted HTML response never creates a page view.
- The hourly byte count is incremented by the same confirmed delta as the F-051 quotas, in the receipt's admission UTC hour and in the same transaction. Retries do not double count. A pre-migration receipt can still update quota totals; earlier surface totals are unavailable and are not reconstructed.
- Disposable PostgreSQL run `codomain-check-3c76c977f41144e3b29876f6da4bdcd1` passed the real migration chain, concurrent cumulative-confirmation deduplication and late confirmation in the original UTC hour. Cleanup was verified.
