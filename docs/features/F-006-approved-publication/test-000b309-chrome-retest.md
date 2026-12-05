# F-006/T5 headed Chrome retest — 000b3097163747406a0661f40239a2f5ae84e71d

Google Chrome 158.0.8127.108, headed, fresh disposable profile, ordinary trust; no certificate override, hosts or trust changes. Candidate branch/HEAD verified, existing synthetic local demo kept running.

- HTTPS `https://publication.test.invalid:25475/`: **trust FAIL** in ordinary Chrome. Page title `Privacy error`, visible text `Your connection is not private`, error `NET::ERR_CERT_AUTHORITY_INVALID`. The supplied leaf is issued by a local mkcert development CA. Screenshot `/private/tmp/codomain-f006-chrome-https-000b309.png`.
- HTTP `http://127.0.0.1:28500/`: **publication view PASS**. The real Chrome DOM displayed `Codomain fixture publication`; document response 200 and linked `http://127.0.0.1:28500/css/app.css` response 200. Page has no title element; favicon request 404. Screenshot `/private/tmp/codomain-f006-chrome-http-000b309.png`.

These observations distinguish the certificate trust failure from availability of published bytes. HTTP is a loopback proxy to the genuine Caddy HTTPS candidate, not publicly trusted HTTPS. Browser network metadata is recorded in `/private/tmp/codomain-f006-chrome-retest.log`; the temporary Chrome process and profile were removed. The demo remained reachable after the retest and retains its scheduled 2026-12-05 06:11:47 UTC expiry.
