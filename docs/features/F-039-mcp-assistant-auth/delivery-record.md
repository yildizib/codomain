# F-039 · T06.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md)

Issue #124; Beads `codomain-2ez`; branch `feat/124-mcp-assistant-auth` from verified `develop` at `506d935ad7cb1b26f9890df86918ac84e7a260ad`.

The disposable Compose edge terminates TLS on `https://localhost:8443` (customize the published port with `CODOMAIN_HTTPS_PORT`). MCP uses `/mcp` on that origin; its plaintext counterpart responds with 403. Local clients should trust the disposable Caddy authority for the intended session rather than disabling certificate verification. The Worker protects token lifecycle records on the existing independent recovery mount; loss of that mount leaves database enforcement active and protection pending.

## Verification and cleanup

- [All four required jobs](https://github.com/yildizib/codomain/actions/runs/49581470624) passed on `b9221294f6ef92216683c7f6bb476201793b3b3f`. The full local suite passed 126 tests and covered 223 of 243 changed executable production lines (91.76954732510288%). A separate single-agent pass reran seven targeted tests on the fixed head.
- Disposable run `codomain-check-f77dadc1f78545e58bd9c98b9c6dcce9` passed PostgreSQL concurrency, owner isolation, independent recovery protection, one-time disclosure, trusted TLS discovery, cookie/plaintext denial, continued credential access after password reset, and immediate revoke. Android Chrome `159.0.8154.58` on the Pixel 10a emulator verified issuance, non-redisclosure, deactivation, reactivation and permanent revocation. Fixed-head CI covered the final transport, including the explicit 405 for authenticated standalone GET.
- [PR #125](https://github.com/yildizib/codomain/pull/125) squash-merged as `9d9af3a8773e3df185be78844b8f0c617023304b`, with tree equality verified. Local `develop` fast-forwarded. Only matching implementation branch refs, disposable Docker resources and the run-owned emulator were removed.
