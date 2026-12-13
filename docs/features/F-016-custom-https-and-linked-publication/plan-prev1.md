# F-016 · Custom HTTPS and linked publication

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 4 register](../../TASKS-prev1.md#phase-4) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Customer serving several HTTPS addresses. **Delivery owner:** Developer. **Prerequisites:** F-008, F-014, F-015.

The Product Owner deferred real external verification to Phase 5 on 2026-12-10. F-015 local acceptance (PR #50) satisfies the local dependency; [#49](https://github.com/yildizib/codomain/issues/49) remains open. Local actual TLS with synthetic certificates and local provider contract evidence are required; no actual provider charges or public DNS/SSL operations are authorized.

## Outcome

Support customer-supplied certificates and SSL purchases. Verify shared publication and rollback on two HTTPS addresses, including a previously disabled address.

## Acceptance

These local criteria contribute to K9–K10 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Agree SSL provider, wildcard coverage and approval behavior when hostname membership changes. |
| K2 | Support customer certificates without an extra SSL fee and fulfill purchased certificates. |
| K3 | Serve eligible addresses through Caddy and coordinate shared live versions with per-address status. |
| K4 | Publish and roll back across two HTTPS hosts, then repeat with one offline and verify both certificate paths. |

## Acceptance scenario

Valid customer-supplied and purchased certificates each serve the intended hostname. An invalid or mismatched certificate leaves existing live hosts operational.

## Architecture and sequencing

Recover customer HTTPS material with the site in T-006. Coordinate readiness and scope changes with F-014. [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0003](../../architecture/adr/0003-durable-uploads-and-reviewed-artifacts.md) · [ADR-0004](../../architecture/adr/0004-private-services-and-persistent-deployment.md) · [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md)

**PO decision (2026-12-10):** Select SSL.com documented reseller contract for local deterministic purchased-certificate verification only, with explicit paid intent and no real provider charge or call. Customer certificate is no extra SSL charge. MVP exact normalized allocated hostname DNS SAN only; wildcard and multi-SAN certificates remain deferred, declared wildcard DNS routing does not enable wildcard serving. Matching key, supported valid chain/time/server-auth and exact name required; failed provisioning preserves current material/publication. Use fresh explicit dashboard approval whenever target membership changes; certificate-ready Pending custom hostname enters Publish target set, never implicitly reactivates an Offline address. Shared site version and rollback for online addresses, independent offline state. Actual local Caddy HTTPS with trusted fixture CA, no bypass of TLS verification. Public TLS, actual paid provider and release evidence remain Phase 5. [SSL.com SWS API](https://www.ssl.com/guide/ssl-coms-sws-api-introduction/) · [Issue #52](https://github.com/yildizib/codomain/issues/52).

Accepted [ADR-0017](../../architecture/adr/0017-custom-certificates-and-linked-publication.md): private immutable material, one selected valid generation/domain, controlled Caddy Unix-socket reload and trusted local SNI verification, durable staging/reconciliation, no automatic activation. Shared ready certificate contract `custom_certificates(domain_id, source, storage_key, fingerprint, not_before, not_after, state='Ready')`; eligibility evaluated at current time. Certificate and linked-publication work split on separate worktrees, integrated before exact-candidate review. Recovery includes private certificate material; public provider/SSL proof remains final gate.

External operating and actual public HTTPS proof deferred to [issue #53](https://github.com/yildizib/codomain/issues/53) in Phase 5; local issue #52 acceptance cannot close #53.
