# F-052 · T09.04 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #163](https://github.com/yildizib/codomain/issues/163) · Beads `codomain-cmo`

Work started from verified `develop` at `8bd2333661a75d464171aa68a06954c7d6ff3bdc`, which includes F-051's local acceptance. F-051's confirmed traffic admission remains the enforcement source of truth. Physical Android and real environment evidence is tracked separately in [#162](https://github.com/yildizib/codomain/issues/162).

## Capture

- Authorized customer GET and HEAD requests are recorded once at origin admission, including quota denials. Unknown or unauthorized private hosts do not create attributed records. Hourly rows are keyed by account, stable site ID and live/draft/preview surface; no visitor headers or URLs are persisted.
- A completed 200 HTML GET received at the response writer counts as one page view unless it is an attachment or the user agent identifies a bot. The page view and receipt retirement are transactional. A partial or interrupted HTML response never creates a page view.
- The hourly byte count is incremented by the same confirmed delta as the F-051 quotas, in the receipt's admission UTC hour and in the same transaction. Retries do not double count. A pre-migration receipt can still update quota totals; earlier surface totals are unavailable and are not reconstructed.
- Disposable PostgreSQL run `codomain-check-3c76c977f41144e3b29876f6da4bdcd1` passed the real migration chain, concurrent cumulative-confirmation deduplication and late confirmation in the original UTC hour. Cleanup was verified.
- Disposable Docker run `codomain-check-af5aa714091048fe9df2a684b289eb69` verified attributed live, draft and preview usage through Caddy and PostgreSQL. Encoded gzip and Range bytes matched both quota and hourly totals; bot, Range, HEAD, 304 and quota responses added no page views. Cleanup was verified.
- Draft PR [#166](https://github.com/yildizib/codomain/pull/166) contains the capture slice. All four [CI jobs](https://github.com/yildizib/codomain/actions/runs/49650710527) passed on `6291089def7d03ca8492424012a67ebcf936d003`. Local application checks passed: 224 tests, a separate 28-test targeted pass and 35/36 changed executable lines (97.22%). Reporting, retention, alerts and the real-assistant publishing journey remain open.

## Report publication and retention

- The Worker refreshes on startup and at each UTC quarter-hour. A database row lock serializes multiple workers; report totals, source acknowledgements and freshness publish atomically. Readers query site or account buckets with an optional surface and time range from one consistent snapshot.
- Hourly, daily and monthly reports use the original admission hour. Once an hour ages out of the report, late confirmations update any still-retained day and month buckets without reviving that hour.
- Disposable PostgreSQL run `codomain-check-da469c0674a2466989c57c59c188f2f3` passed the migration chain, owner and surface attribution, concurrent refresh, retry after a proven rollback, late bytes and views, and the 30-day/12-month retention boundaries. Cleanup was verified.
