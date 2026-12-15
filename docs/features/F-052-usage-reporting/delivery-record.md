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
- Full Docker run `codomain-check-408acef3f3704556868ebb5748fa3a66` verified initial publication by the normal Worker and the Caddy/TLS journey; cleanup passed. All four [CI jobs](https://github.com/yildizib/codomain/actions/runs/49652843723) passed on `86a4a734f2045caefde553cb45f035a8efec5fa6`.

## Dashboard and MCP reads

- Dashboard `/account/usage` calls `GET /api/v1/account/usage`; MCP exposes `usage_report`. Both use the same authorized report snapshot and return refresh time, precision-safe totals, and period/surface rows. `from` is inclusive and `until` is exclusive, filtering by UTC bucket start.
- The caller's verified session or active MCP credential supplies the account. Site selection also checks active site ownership within the same database transaction as the report read. Foreign and missing sites receive the same response. The report request does not accept an account identifier.
- Disposable local PostgreSQL run `codomain-check-72d6530699764b3aa21a45fb3b766378` verified agreement between the REST controller and MCP tool, UTC date and surface filtering, exact byte totals above the JavaScript safe-integer range, cross-account denial, injected account scope rejection, and credential revocation. Cleanup passed.
- All four [CI jobs](https://github.com/yildizib/codomain/actions/runs/49655231793) passed on `33cefd0eb3abfd4676b0b87dab8f9d358437845e`. Disposable Caddy/PostgreSQL run `codomain-check-0909c8c5c2794fb9b1b24603ab656b19` passed the authenticated Dashboard REST and TLS MCP journey with two accounts and verified cleanup. Local checks passed 233 tests, including a separate 19-test pass, and covered 224/237 changed production lines (94.51%).

## Traffic threshold notices

- Site and account pool notices are committed with the authoritative monthly counters at 80%, 90% and 100%. Decimal-string byte values preserve the crossing snapshot, including the top-up effective at the time. Concurrent confirmations serialize on the same counter rows, and retries reuse the same month and threshold.
- All three traffic models use the same applicable quota scopes as admission. A top-up changes subsequent checks without removing or repeating a notice in that month; UTC rollover starts a new set. Page views, unconfirmed bytes and analytics refreshes do not trigger quota notices.
- Dashboard Usage and MCP `usage_report` expose the current UTC month's notices alongside the filtered historical report. A site query includes only that site's notices and its account pool's notices. Email delivery, channel preferences, notification center and automatic per-credential MCP delivery remain F-054 work.
- Disposable local PostgreSQL run `codomain-check-4d754f85d32c47a7a5e0867bdae5bcba` passed 80/90/100 boundaries, all three quota models, exact top-up thresholds, concurrent and retried confirmation deduplication, isolated notice reads, UTC rollover and rollback of notices with failed counter updates. The same run passed traffic accounting and report retention regressions and verified cleanup. Local build, typecheck, lint, format, contracts, boundaries and 245 application tests passed; the focused notice/report pass ran 37 tests.
- The staged candidate covered 271 of 285 changed executable production lines against `origin/develop` (95.09%).
- All four [CI jobs](https://github.com/yildizib/codomain/actions/runs/49657598277) passed on `c40a1d66cccf9ffbe31c45817a5826a6efd8b2dd`, including the disposable infrastructure suite with the PostgreSQL traffic threshold fixture.

## Real assistant and browser journey

- Disposable Docker run `codomain-check-9b5da3b389f44ee08d4ebfd795556b56` verified the implementation at `7478960655ed0c4ea0283ca15fcd868d9a54ba1f`. Claude Code 2.1.345 connected over TLS MCP, created a site, acquired a draft lease, uploaded the first edit, captured its version and released the lease. Separate Chrome 159.0.8154.59 verified the exact preview HTML and a 404 on the unpublished live hostname.
- Claude Code reacquired the lease, continued editing, captured another version and published it. The Dashboard API confirmed the site was online. Chrome verified both the new public HTML and the unchanged first preview. Claude Code then published the earlier retained version as a rollback, and Chrome verified the exact earlier public HTML.
- Setup-only and early publication attempts exited nonzero with verified cleanup. The passing run explicitly checked the MCP publication result, site state and Chrome response independently and verified Docker cleanup. All four [CI jobs for the tested implementation](https://github.com/yildizib/codomain/actions/runs/49658415475) passed. The delivery used a separate single-agent verification pass. Physical Android, VPS and real external-service acceptance remains tracked in [#162](https://github.com/yildizib/codomain/issues/162).
