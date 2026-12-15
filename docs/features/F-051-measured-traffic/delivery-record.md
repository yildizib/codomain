# F-051 · T09.03 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #159](https://github.com/yildizib/codomain/issues/159)

Beads `codomain-voy` · [Implementation PR #161](https://github.com/yildizib/codomain/pull/161).

## Crash-boundary probe

Disposable run `codomain-check-c014ad98e35142eaa34304468a93b423` confirmed 290 gzip body bytes durably while the response remained open and 581 bytes on normal completion. `SIGKILL` immediately before and after the second write produced the same journal (290 confirmed, 291 pending). The client received 290 bytes before the write and 581 bytes after the write. Cleanup passed.

The probe isolates the response writer and durable store; it does not measure Caddy's kernel buffers or claim physical client delivery can be committed atomically with PostgreSQL. It complements the F-032 Caddy observations, which showed normal encoded and Range totals but no recoverable completion record for a forced stop.

## Approved recovery policy

Only durably confirmed encoded body bytes count toward usage and admission. An unconfirmed final write after a forced stop may undercount usage; it does not reserve capacity. Matching cumulative confirmations must be safe to retry. This decision supersedes the proposed recovery hold.

## Delivery candidate

- The authorized resolver admits live, draft and preview against the same UTC-month site and account counters. Caddy's internal origin applies Range, conditional requests and compression before the API relays the encoded body. The relay strips internal transfer metadata and awaits durable confirmation after each response write of at most 16 KiB.
- The write boundary is the relay's handoff to public Caddy. Proxy and socket buffers can separate that handoff from client receipt. The confirmation proves the encoded bytes accepted by the response writer and committed to PostgreSQL; it is not a client delivery receipt.
- Cumulative confirmations atomically update both counters in the admission month. Successful and disconnected transfers retire their receipts; the worker removes receipts idle for 24 hours without decrementing totals. Policy and top-up mutations use the existing transactional audit hook. The usage reporting and administrator interfaces are tracked by F-052 and F-057.

## Verification in progress

- `codomain-check-8265cca88412423799d2594073e7ec6b`: PostgreSQL migrations, concurrent confirmation deduplication, atomic rollback, overage, hybrid top-ups, pooled admission and UTC rollover passed; cleanup verified.
- `codomain-check-0ef05917dbdd4a69b0875e876a083813`: initial relay candidate passed PostgreSQL/Caddy/TLS, including draft and preview revocation, live indexing, conditional requests, Range and rollback; cleanup verified. This predates the final quota fixture.
