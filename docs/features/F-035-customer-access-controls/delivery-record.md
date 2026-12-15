# F-035 · T04.02 — Delivery

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #111](https://github.com/yildizib/codomain/issues/111)

Work started on `feat/111-customer-access-controls` from verified `develop` at `fc28db20caef6432833804bfbe1f249d8a23f6d3`, the F-034 merge.
The candidate includes the F-034 acceptance record from the verified base `935d5671a19875af67a03d9b7f13c4e59fb8b5f5`.

## Implementation and configuration

- Customer Google sign-in uses authorization code with PKCE, single-use browser-bound state, nonce, provider signature/issuer/audience validation and a verified email. A matching email cannot automatically link a Google subject. Linking requires a verified existing session, its CSRF proof and fresh current-password proof. The repository rechecks the owner and credential version under lock before adding the link.
- Password and Google sign-in share session admission. Optional email OTP uses a transactional challenge and encrypted Worker intent, five-minute code expiry, 60-second resend cooldown, three replacements and five failures per attempt. Changing the setting invalidates existing panel sessions.
- Redis imports pre-existing F-034 session records into account-scoped indexes before admission. It counts and replaces sessions atomically, publishes revocation to SSE, and retains sessions when a lower limit blocks further admission. The global default is five; `CODOMAIN_PANEL_SESSION_LIMIT` overrides it for the local runtime. Remember me is unchecked and changes the cookie lifetime from 24 hours to 30 days.
- Sign-in activity and owner-only security alerts retain 90 days by default. A trusted sign-in from a new browser device, or five consecutive incorrect passwords for a verified account, records an attributable alert and mail intent. Continued failures cannot generate more than one password alert per hour.
- Set `CODOMAIN_GOOGLE_CLIENT_ID` and `CODOMAIN_GOOGLE_CLIENT_SECRET` together. The Google redirect URI is the configured panel origin followed by `/api/v1/account/google/callback`. Automated verification uses signed fixture identities and disposable mail; no external client credentials are required in CI.

## Verification

- Local build, TypeScript, lint, formatting, dependency boundaries, generated contracts, documentation links and dependency audit passed. The local suite passed 95 tests and covered 603 of 729 changed executable production lines (82.71604938271605%).
- Run `codomain-check-18f80ec84cae4e1e9e505e1317d42f06` proved the Google identity database races, email OTP through Mailpit, remembered sessions, concurrent admission and SSE replacement. The previous password fixture assumed revocation would be the next read even when a same-account sign-in event was buffered. Its closure check now waits for the bounded stream to end. Run-owned resources were removed.
- Client acceptance targets Android. iOS, iPadOS and macOS are deferred. Live Google sign-in with an external OAuth client is outside the disposable fixture.
- On run `codomain-check-d2733a5f32654c17be7f5c32f4491e7e`, Android 17 Chrome `159.0.8154.58` on a Pixel 10a emulator passed registration, email verification, OTP gating, remembered cookie, history, new-device alerts and session revocation. The disposable PostgreSQL, Redis and Mailpit checks passed alongside the F-034 HTTP regression, including password-reset SSE closure. Chrome's default debugging socket was used after the launcher did not connect to its custom socket.
- The separate single-agent review covered the Google callback and state replay, linking ownership and credential version checks, OTP retry and resend boundaries, and Redis admission and legacy session compatibility. This and the Android evidence are recorded on [PR #113](https://github.com/yildizib/codomain/pull/113#issuecomment-7736805731).

## Acceptance and cleanup

- [PR #113](https://github.com/yildizib/codomain/pull/113) merged to `develop` as `6d2fa0d3e67aa170e5a77e29fd1de6f503d90ee7` from head `ed5e9eb47e68109ab0a2863aeafe292ef5024396`. [All four fixed-head CI jobs](https://github.com/yildizib/codomain/actions/runs/49552572304) passed.
- The squash tree matched the delivered head. Local `develop` was fast-forwarded and both implementation refs were removed after verifying their head. The run-owned emulator and Docker resources were removed. The wrapper reported exit 143 because its stalled launcher was stopped after running the acceptance and regression commands against the same services through the replacement connection.
