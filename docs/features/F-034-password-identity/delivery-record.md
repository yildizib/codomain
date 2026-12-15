# F-034 · T04.01 — Delivery

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #109](https://github.com/yildizib/codomain/issues/109)

Base `59cd4d6919b5f1cd77abc2d900504d11ad9aa999`. Work started on `feat/109-password-identity`. F-033 is complete; its HTTP and panel SSE conventions remain the transport baseline.

## Reference implementation

- Browser registration stores separate versions of Terms and Privacy acceptance, with the selected locale. The local fixture uses review-only policy versions; release validation of the legal documents is tracked under F-066.
- PostgreSQL owns account and link state. Registration and replacement record protected mail intent in the same transaction. The Worker uses the Operations claim before SMTP and leaves uncertain sends unreplayed.
- Panel sessions use Redis and server-side CSRF verification. An account session-version check makes old cookies ineligible after a password reset. Redis revocation closes open SSE streams and a subscriber disconnect closes its local streams. Identity does not alter MCP credentials.
- The owner approved hourly defaults of 10 per IP for each of registration, verification resend and password-reset requests. Resend and reset each have their own three-per-email budget. `CODOMAIN_ACCOUNT_LINK_LIMITS` overrides all three local configuration values as a single validated JSON object.

## Local activation

Start and migrate PostgreSQL before enabling Identity. Set `CODOMAIN_IDENTITY_KEY` to a private 32-byte hexadecimal key shared by API and Worker, `CODOMAIN_TERMS_VERSION` and `CODOMAIN_PRIVACY_VERSION` to the current versions, and `CODOMAIN_PANEL_ORIGIN` to the exact public origin. Local Compose wires PostgreSQL, Redis and Mailpit. Use `http://localhost:<port>` for the browser fixture. Behind a reverse proxy, set `CODOMAIN_TRUSTED_PROXY_IP` to the actual immediate proxy address; only an exact socket peer match allows the proxy-supplied client IP.

## Verification

- Disposable run `codomain-check-109e4083c5f244e396a4eb5c0afb702c` passed the migration, durable job restart/recovery and identity persistence checks, plus API/SMTP verification of localized mail, link replacement and single use, unverified denial, CSRF, logout/reset SSE closure and login cooldown. Cleanup verified.
- Chrome run `codomain-check-3fbe21fc83b44da99faa3c2517ecf577` exercised Turkish registration, legal acceptance, unverified sign-in, resend, replaced-link rejection, verification, logout, reset and sign-in with the new password. The repeated HTTP and persistence checks and cleanup passed.
- Run `codomain-check-8e5bfd2df4bb47cb8a8972bff5d9e753` also proved browser rejection of an expired link and resend recovery. The live HTTP checks exercised the approved default email throttles for resend and reset, including unknown-address neutral responses and `Retry-After`. Cleanup verified.
- Local checks passed: build, TypeScript, formatting, lint, dependency boundaries, generated contracts and documentation links. Dependency audit found no advisories. The 79-test run covered 545 of 617 changed executable production lines (88.33063209076175%).
- Local review covered policy version checks, transaction and lock ordering, failure redaction, cookie/CSRF handling, and independent panel/MCP credential lifecycles. Local verification passes were performed by the same agent. GitHub checks on a fixed head are required before merge.

The sign-in history and security alert work belongs with F-035. General SMTP retry configuration and audited resends are tracked under F-058. Neither is verified by this reference delivery.

## Acceptance and cleanup

- [PR #110](https://github.com/yildizib/codomain/pull/110) merged to `develop` as `fc28db20caef6432833804bfbe1f249d8a23f6d3` from reviewed head `49a699a37ea539574b4f26881d3e7536f3f517cc`.
- [Fixed-head CI](https://github.com/yildizib/codomain/actions/runs/49544532614) passed application, documentation, local infrastructure and PR secret-scan checks. Final disposable Chrome run `codomain-check-121d66bdd03f4ef8b289fcd34a2cd47d` passed, with cleanup verified.
- The PR tree matched the squash commit. Local `develop` was fast-forwarded, and the matching local and remote implementation branches were removed after verifying their recorded head. Production deployment was outside the delivery.
