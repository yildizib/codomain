# F-024 · T01.01 — Ownership and public contracts

[Main register](../../tasks.md#phase-01--system-architecture-and-technical-design) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #84](https://github.com/yildizib/codomain/issues/84) · `codomain-nr5`

Developers need one owner for every record, use case and shared port before application code starts in Phase 03. Customers need every surface to isolate their account in the same way. Phase 01 is delivered with [F-025](../F-025-failure-and-recovery/plan.md) in one documentation PR.

| Criterion    | Required outcome                                                                                                                                                                                | Evidence owner and stage                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| K1 — T01.01a | Every web, API, MCP, Worker and CLI entry point maps to shared use cases. Every record and shared port has one owning module and an owning task that introduces it no later than its first use. | Architect [ownership map](ownership-map.md); Reviewer verifies the fixed candidate.                   |
| K2 — T01.01b | REST, SSE, MCP, private delivery and errors state the identity source, the ownership check and what another account sees. Resources of other accounts cannot be told apart from missing ones.   | Architect review in the [architecture](../../architecture.md); Reviewer verifies the fixed candidate. |

Out of scope: application code, CI configuration and deployment.

## Decisions

- **Owner, 2026-12-15.** Registration with an email that already has an account shows only "Please enter a valid email address". It does not say that an account exists and sends no email. Password reset and verification resend always show a neutral confirmation and send mail only if the account exists. Accepted risk: the registration response differs from that of a new address.
- **PO under delegated owner authority, 2026-12-15.** Support mode may inspect content but never sees share-link URLs. Suspended or deletion-pending sites show the neutral temporary-unavailability page without a reason.
- **PO under delegated owner authority, 2026-12-15.** Registration, password reset and verification resend are rate-limited per IP address, and reset and resend also per email address. Over the limit, the answer is `429` with `Retry-After` and does not reveal whether an account exists. Super Admins can configure the values.
- **PO under delegated owner authority, 2026-12-15.** An invalid, revoked or unknown link host returns the standard 404, so a visitor cannot tell a revoked link from one that never existed.
- **PO, 2026-12-15.** A task that is the first consumer of a shared port may also own it, if it defines the contract before its first use. A separate task would add no safety.
- **PO, 2026-12-15.** ADRs 0001 to 0004 are accepted.
- **Open.** The owner confirms the rate-limit values for registration, password reset and verification resend before T04.01 is accepted.

The Architect's decisions are recorded in the [architecture index](../../architecture/README.md).
