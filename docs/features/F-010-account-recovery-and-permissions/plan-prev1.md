# F-010 · Account recovery and permissions

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 3 register](../../TASKS-prev1.md#phase-3) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer with a forgotten password or inactive account. **Delivery owner:** Developer. **Prerequisites:** F-001, F-002, F-008, F-009.

## Outcome

Deliver password reset and verify the active and inactive capability matrix, including existing tokens, dashboard read access and taking one publication offline.

## Acceptance

These local criteria contribute to K6 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Let a verified customer of either status request password recovery by email and replace their password once with a valid unexpired link. Keep public request responses uniform and invalidate previous dashboard sessions on successful replacement. |
| K2 | Apply the product's active and inactive matrix in dashboard commands and MCP authorization. An existing MCP token cannot bypass inactive account checks. |
| K3 | Keep owned dashboard reads and the single-publication offline action available to a verified inactive owner. Preserve selected versions, domains and sibling publication states and content. |
| K4 | Independently exercise authenticated active and inactive paths, reset expiry and reuse, concurrent signin and reset, and preserved persisted state on denied or interrupted writes. |

## Acceptance scenario

A verified owner follows a recovery link from the configured SMTP mailbox, submits a replacement, and signs in again. A second submission of the link or the old password fails. Previously issued dashboard sessions no longer authorize. In an inactive account, password recovery leaves the account inactive and keeps the existing MCP token blocked. After signing in, that owner can read their site and take one live hostname offline while the sibling remains live.

Unknown and unverified accounts receive the same request response as verified accounts. An expired, consumed or superseded recovery link cannot change the password. Visiting the link alone does not consume it. A mail failure allows a later request, and an interrupted password replacement leaves the previous password and sessions usable until a successful replacement.

## Architecture and sequencing

The Architect recommended reusing the configured canonical dashboard origin, SMTP and password policy. The Product Owner accepted verified-account recovery for either status, a digested and expiring single-use token, and atomic password replacement and dashboard session invalidation. The request response does not reveal account existence or SMTP outcome. An asynchronous bounded send with a persisted account cooldown supports retry without exposing the delivery result. The recovery link uses the configured public origin, and reset forms require same-origin submission. Verify expiry after locking the account.

The recovery service prepares and sends mail after the uniform response, with its own delivery time bounds so existing registration mail handling remains intact. Confirm an eligible token before asynchronous hashing and recheck it with database time after locking. Protected dashboard writes also use current database time for session validation after locking.

Bind recovery delivery to the actual mailbox address proven by email verification. Preserve the delivery address's spelling separately from the normalized account lookup key. An existing verified account without that persisted proof keeps its current sign-in and abilities. From its authenticated dashboard, the owner can confirm the recovery mailbox using their current password and a mailbox link. Recovery mail becomes available when confirmation binds the exact address. This setup preserves the account's identity and existing verification.

Preserve the standing capability policy, verification, consent state and MCP credentials. Serialize sign-in and sensitive dashboard mutations with recovery when issuing or validating sessions. Confirm the existing account-status checks through both channels and preserve the offline exception for one selected owned publication. The account activity UI remains in F-011.

[ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md) · [ADR-0011](../../architecture/adr/0011-dashboard-password-recovery.md) · [Issue #38](https://github.com/yildizib/codomain/issues/38)
