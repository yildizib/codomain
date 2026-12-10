# ADR 0014: Live quota configuration

**Status:** Accepted

## Context

[ADR 0001](0001-application-runtime-and-postgresql.md) requires PostgreSQL-backed product settings with startup load, notification refresh, reconnect recovery and transactional allocation. [ADR 0002](0002-site-versions-and-hostname-state.md) separates domain provisioning from publication state; [ADR 0013](0013-account-domain-administration.md) defines the verified Active Super Admin session, attributed transitions and quota membership of allocated platform hostnames. The existing `product_settings` row for `platform_subdomain_allowance` is initialized to 5, with a nonnegative PostgreSQL INTEGER value. Web and MCP already share the allocating transaction and account lock. F-013 adds administration, audit and live configuration propagation without replacing these contracts.

## Options considered

- Enforce an allowance only from each process's cache, or read the authoritative row in the allocation transaction. Cache-only enforcement cannot protect concurrent requests when notifications are delayed or missed; a locked row read preserves the existing allocation semantics at the cost of database access already incurred by allocation.
- Force accounts above a reduced limit to surrender hostnames, or retain all existing allocations and apply the new limit to future allocations. Retention avoids involuntary publication disruption and irreversible deletion; accounts above the limit cannot allocate until their count falls below it or the allowance increases.
- Poll PostgreSQL, add an external configuration service, or use PostgreSQL LISTEN/NOTIFY with startup and reconnect reload. A dedicated listener connection per interested process provides prompt propagation without a new service; notifications are advisory signals, not a durable history.

## Decision

### Setting and reduction semantics

Keep the existing setting and seed. An additive migration introduces product-setting history; it never resets an existing allowance. Accept integer values from 0 through the PostgreSQL INTEGER maximum (2147483647), with no additional product cap. Reject malformed, negative, fractional, overflowing, or ambiguous form inputs without changing the setting or its history.

Count Active and Inactive platform domain records per account; exclude Removed records and future non-platform domain sources. An allocation succeeds only when the count before insertion is strictly below the current allowance and the other existing allocation rules permit it. Lowering the limit, including to zero, leaves all existing domain, site, publication, version, content and history state unchanged. Removing a hostname frees its quota slot but does not permit hostname reassignment; existing domain management and publication rules still apply. Increasing the allowance permits subsequent allocations subject to the same rules.

### Attribution and transaction ordering

Expose the setting editor in the existing Super Admin dashboard. A save requires the existing same-origin policy and transaction-level revalidation of the verified Active session and persisted Super Admin role. Derive the actor exclusively from the authenticated account. Maintain dedicated product-setting history using the setting key, previous and new integer values, timestamp, authenticated administrator account identifier and `super_admin` source. Display the attributed transition history in the privileged administration area, not the customer activity projection.

Preserve the shared allocation transaction's lock order: account, session or MCP credential, then setting row. Allocation takes a shared lock on the authoritative row; the same account lock serializes its allocation count and insertion against other allocation and removal operations. Quota saves first lock and authorize the actor account and session, then exclusively lock the setting row. Do not acquire additional account locks after taking the setting lock. Read the previous value under that lock, update the value, append the audit row and invoke PostgreSQL notification for the key in the same transaction; only commit makes the notification observable. A same-value save is a no-op without a second history transition or notification. The setting row serializes concurrent saves and establishes their ordering against allocations; a denied allocation commits no new site, domain or domain transition.

### Instance lifecycle and read behavior

Web and MCP share a configuration-cache implementation and use the existing PostgreSQL connection configuration. A dedicated session subscribes with LISTEN before loading the initial current row. A process completes its initial load before accepting normal requests. Treat notifications as invalidations, not as values to apply from the payload. Serialize or coalesce refreshes while ensuring a notification arriving during a refresh still causes a fresh read, so out-of-order completions cannot overwrite a newer cache. Subscribe again and reload current state after reconnect, even when no notification was received. On connection loss or refresh failure mark the advisory value unavailable, use bounded retry delays, and disregard callbacks from retired connections. Cancel reconnect attempts and close the listener on shutdown. A listener is needed only for interested Web and MCP processes; Worker does not consume the allowance.

Use the in-memory setting for advisory display in the Web administration/subdomain views and the existing MCP subdomain name-check response. The latter may provide the advisory allowance as an additive field when available, or null when unavailable; hostname availability continues to mean name availability, not allocation authorization. Show unavailable status instead of substituting the initial seed or representing an invalidated value as current. Neither a cached high value nor a cached low value authorizes or rejects allocations; the allocating transaction always reads and locks the current PostgreSQL setting. If the authoritative database setting is unavailable, the allocation fails rather than falling back to stale data. Administrative input errors and authorization denials do not mutate state; database/read failures are reported without exposing internal error details or claiming that an uncommitted update succeeded.

## Contract examples

- With a quota of five, five allocated platform domains including one Inactive count as five. Reducing the quota to three leaves the existing hostnames and live publications unchanged; removing two leaves three and cannot yet permit a new allocation. Removing one more leaves two, so one new allocation is permitted. The removed names remain reserved.
- Zero is valid and permits no new platform allocations; 2147483648, a negative value, a fraction, a blank or a malformed repeated input are invalid. Raising the quota to one permits a customer with zero allocated platform domains to allocate one.
- A disconnected listener misses a committed change from five to two. Its cache is unavailable; an allocation still uses the authoritative value two through PostgreSQL. After reconnection, the process subscribes and loads two without needing another update. A rolled-back save neither updates the row or audit nor notifies listeners.
- With one available quota slot, simultaneous dashboard and MCP allocation requests for the same account cannot both commit. A save racing allocation is ordered by the setting lock: an allocation committed before the save uses the old limit; an allocation ordered after the save uses the new limit.

## Consequences

The initial and upgraded database continue to use one source of truth, existing transactional domain rules and one supported migration path. A logical quota decrease has no destructive reconciliation job, file access or new account override. Each interested instance incurs one dedicated listener session and must recover it independently. Cached displays can briefly lag a commit; only allocation and setting mutations require linearizable ordering through the locked database row. The administrative history provides durable attribution independently of the ephemeral notification channel. Any future setting type, per-account override, custom-domain allowance or destructive quota-reconciliation policy requires a separate decision.
