# ADR 0012: Account-private activity history

**Status:** Accepted

## Context

[ADR 0006](0006-shared-access-rules-and-activity.md) requires account-private activity and transactional state history. The application already records entity transitions in PostgreSQL. It also records MCP initialization and site reads. Some legacy denied MCP reads store the identifier supplied by the caller before checking ownership. [ADR 0009](0009-approved-rollback-and-publication-outcomes.md) records definitive publication failures after undoing an attempted switch. [ADR 0010](0010-site-version-retention.md) retains immutable removal metadata on version rows.

## Options considered

- Copy existing changes into a separate activity ledger for simpler reads. This adds a backfill, requires correlating duplicate events and makes migration responsible for recovering previous state.
- Read existing history alongside a typed ledger for observations that have no existing history. This keeps history atomic at existing write sites and lets the first release include prior events for which records exist.

## Decision

Use one PostgreSQL activity projection for the dashboard. A current verified dashboard session identifies the account. Active and Inactive accounts can read their own timelines. Use that account in every source query, including joins to the owners of historical resources. Use account-independent action labels and stable resource types and identifiers. Keep entries for historical resources even when the current resource inventory omits them. Return a bounded page, ordered newest first with a unique key made from time, source discriminator and record identifier. Preserve database timestamp precision in the page cursor. Serve the page with private, non-cacheable responses.

Read the existing account, credential, domain, upload, operation, preview, approval and publication histories, definitive publication outcomes, and version creation and removal records. Successful entity changes use their existing transactional records as the activity evidence. Include version removal metadata for manual and automatic removals. Different resources changed by one operation can have their own transition entries. An idempotent replay can record a request outcome without adding a second state transition. A failed publication with a recorded definitive outcome uses that outcome as canonical and retains the prior live state.

Append typed observations for authenticated MCP initialization, supported MCP operations and supported dashboard actions whose outcomes have no corresponding product history. MCP initialization counts when the server accepts the authenticated `initialize` request. Each subsequent operation still performs its existing authorization. Use a single observation for each outcome represented in the activity feed. Record the successful completion of dashboard sign-in, verified recovery mailbox confirmation and password reset in their existing state transactions. For a request that does not change product state, record its outcome when known. If recording an observation after a domain transaction fails, keep the committed domain result and report the recording failure without request data.

An observation contains the verified account identifier, time, fixed action, source and outcome, with the verified MCP credential identifier when applicable. It can carry the type and stable identifier of a resource verified as belonging to the account. A foreign, missing or invalid target has no displayed resource identifier. A denied request belongs only to the authenticated caller. Resource-free actions can omit the resource. Use only explicit safe fields in the timeline and in its underlying write paths. Keep credentials, password and token digests, session data, recipients, preview links and secrets, raw errors, request keys and bodies out of observations and output. Leave rejected authentication, unknown protocol operations, routine navigation and anonymous recovery requests out of the customer timeline.

Preserve existing MCP observations. Project an allowlisted legacy connection or site-read outcome only when its credential belongs to the recorded account. A successful historical site read can display a site identifier when its ownership is verified. Legacy denied site reads display an empty resource. The prior raw resource field stays in restricted storage, and the new writer accepts only verified resource references.

Retain activity and state history without automatic expiration for this rollout. Pagination limits what each response returns. A time-based purge or physical reclamation requires a separately agreed retention policy.

## Consequences

The timeline can expose existing transition records immediately and includes newly observed actions from deployment onward. It cannot reconstruct past requests that produced no retained record. The migration is additive, and the database migration precedes rollout of the new Web and MCP code. Staggered rollout can leave a gap in the new observation coverage for requests handled by old code. The database continues to grow with history. [ADR 0013](0013-account-domain-administration.md) defines attributable recorded content bytes, which exclude database/history storage; a time-based retention policy remains open.
