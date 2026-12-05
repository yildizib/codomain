# F-006/T5 supplied-certificate local browser test — 000b3097163747406a0661f40239a2f5ae84e71d

Candidate: branch `codex/feature/approved-publication-28`, exact frozen HEAD above. Expected: synthetic owner publishes a Worker-sealed artifact for `publication.test.invalid`; Caddy presents the provided certificate, and Chrome loads the same HTML and CSS as the sealed manifest and protected preview. Only loopback and disposable PostgreSQL, Caddy, ClamAV, Chrome profiles and test account were used. No production deployment or user data.

## Certificate and trust

- **Certificate/key match PASS:** SHA-256 of DER public keys matched. Supplied leaf SAN: `publication.test.invalid`; validity 2026-12-05 05:21:45 UTC to 2029-03-05 05:21:45 UTC. Issuer is the local **mkcert development CA**, not Let's Encrypt. Leaf SHA-256 fingerprint `BB:BF:E2:63:3D:F0:42:8E:D1:24:DD:0B:A6:5C:BB:98:70:DA:83:4F:3F:18:2B:44:43:A6:28:23:F1:78:D8:CD`.
- **Scoped chain and hostname PASS:** OpenSSL verified the leaf against the existing public mkcert root; Node HTTPS verified that root and exact hostname against the Caddy response and confirmed its served leaf fingerprint. Default OpenSSL verification lacked the issuer.
- **Ordinary isolated Chrome trust FAIL:** without any certificate override, Chrome presented “Your connection is not private” and `NET::ERR_CERT_AUTHORITY_INVALID`. No system, browser-user profile or hosts trust was changed. Consequently this certificate does not demonstrate publicly trusted Let's Encrypt.
- **Isolated pinned browser PASS, qualified:** a new disposable Chrome profile used only `--ignore-certificate-errors-spki-list` for the supplied leaf public-key SHA-256, plus loopback hostname mapping. This is a key-scoped exception, not normal trust and not evidence of public PKI validation. Chrome rendered “Codomain fixture publication”; document and `/css/app.css` each returned HTTP 200 with browser-reported security state `secure` under that exception. Screenshot: `/private/tmp/codomain-f006-live-000b309.png`.

## Publication and bytes

Real Worker + ClamAV scanned and sealed two synthetic files, without manually forcing Ready. MCP request and apply used normal product services with a synthetic owner decision, then identical retry returned the same version. The live platform domain was `publication.test.invalid`, platform base `test.invalid`; preview and service origins were distinct. Local Caddy used a task-private mode-0600 key copy and read-only mount. HTML and CSS preview and live HTTPS hashes both matched the same sealed manifest:

- `index.html`: `3f1322393184cf513f75d79699e11e521a5fe65423f94dfe2ac9eb856a9e44e1`
- `css/app.css`: `7c98040a541657584690ae2a1cc3b42a8b53b159cc60c5d3abbfecbaeac6c94a`

A changed hostname after approval was rejected; live HTML stayed unchanged and a new PostgreSQL connection read the same selected version, one version and one publication history row. Combined fixture PASS; log `/private/tmp/codomain-f006-t5-supplied-cert.log`; adapted harness `/private/tmp/codomain-f006-t5-supplied-cert-harness.js`. Earlier detailed K1/K2 and authorization evidence remains in `test-000b309.md` for this same SHA.

## Scope and disposition

Local routing/bytes **PASS** with scoped root validation and SPKI-pinned browser; normal Chrome public trust **FAIL** for this supplied local development certificate. The plan's Let's Encrypt certificate check is **not satisfied**. Caddy-managed production issuance, public DNS, public HTTPS and separate-host ingress remain **UNKNOWN**. No ACME attempt was made. Cached images were reused; free disk was 43 GiB before the run. All task-owned copied key material, temporary DB, Chrome profiles and containers were removed; original Downloads files and global trust were untouched. Assigned worktree released.
