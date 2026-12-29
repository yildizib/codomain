# Codomain — V1 architecture

**Status:** Target architecture for V1. [product.md](product.md) defines the required behavior, limits and acceptance scenarios. This document assigns responsibilities, identifies the authoritative data for each operation and describes how to preserve that behavior across failures. It is not evidence that the system has been deployed or tested.

Decision records and their reasons are indexed in [architecture/README.md](architecture/README.md).

Codomain is a **modular monolith with separate process entry points**. A browser, an AI assistant and a background job can invoke the same publishing rules. None can bypass those rules by writing directly to a live directory. A publication changes which immutable snapshot visitors see.

| Question                      | Start here                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Where does a request go?      | [Runtime topology](#1-runtime-topology) · [Interfaces and identity](#3-interfaces-and-identity)                                       |
| Where does new code belong?   | [Code boundaries](#2-code-boundaries) · [Data ownership](#4-data-ownership)                                                           |
| How do edits become public?   | [Drafts and uploads](#5-drafts-and-uploads) · [Publication](#6-publication-and-rollback) · [Delivery](#7-static-delivery-and-traffic) |
| What happens after a failure? | [Jobs](#8-background-work-and-events) · [Operations](#9-deployment-and-operations) · [Recovery](#10-backup-and-recovery)              |
| What must be demonstrated?    | [Verification](#11-verification-and-release-gates)                                                                                    |

## 1. Runtime topology

One production VPS runs Docker Compose. Development uses the same service boundaries on a local laptop with separate data, secrets and configuration. There is no staging environment. Development mail must not reach real customers.

```mermaid
flowchart TB
    Browser["Customer or administrator"] -->|HTTPS| Edge[Caddy]
    Assistant["AI client"] -->|HTTPS /mcp| Edge
    Visitor["Site visitor"] -->|HTTP| Edge
    Edge -->|Pages| Web[Next.js]
    Edge -->|REST and SSE| API[NestJS API]
    Edge -->|Streamable HTTP| MCP[NestJS MCP]
    Edge -->|Private delivery decision| API
    Edge -->|Read only| Content[(Verified site files)]
    API --> DB[(PostgreSQL)]
    MCP --> DB
    API --> Redis[(Redis)]
    MCP --> Redis
    MCP --> Intake[(Private upload area)]
    Worker[NestJS Worker] -->|BullMQ| Redis
    Worker --> DB
    Worker --> Intake
    Worker --> Scanner[ClamAV]
    Worker --> Content
    Worker -->|Active SMTP| Mail[Postfix or external SMTP]
    Worker -->|Backup jobs| NFS[(Mounted NFS)]
    API -->|Read only| Content
    MCP -->|Read only| Content
    Worker --> Archive[(Private export archives)]
    API -->|Read only| Archive
```

The diagram shows runtime connections, not source dependencies. The API, MCP server and Worker each load the same application code in their own process. They communicate through committed state and jobs; an MCP tool does not call the public REST API to perform a second copy of a use case.

API and MCP read verified files only through the Content manifest reader, after authorization. Export archives live in a private area outside every public root; the API serves them to the signed-in owner.

| Entry point                                           | Responsibility                                                                                 | Excluded responsibility                                                |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Caddy                                                 | Host routing, panel TLS, static transfer, compression, range and cache behavior                | Deciding who owns a site or which version may be published             |
| `web`                                                 | Landing page, onboarding, customer Dashboard and Super Admin UI                                | Database access, business authorization, a second application backend  |
| `api`                                                 | REST, panel authentication, SSE and internal site resolution                                   | Running scans, builds or long jobs inside requests                     |
| `mcp`                                                 | Authenticate assistants, expose tools, receive uploads and report progress                     | Managing accounts, issuing tokens or overriding publication policy     |
| `worker`                                              | Scheduled and queued work, scanning, materializing content, notifications, cleanup and backups | Trusting an old authorization decision merely because a job was queued |
| `cli` (commands in the Worker image, run on the host) | Bootstrap token, SMTP repair, administrator recovery and full restore through shared use cases | Any network interface; a fifth deployable application                  |

Expose only the intended Caddy routes publicly. PostgreSQL, Redis, ClamAV, local SMTP and internal delivery endpoints stay on private networks. Local Postfix listens at `smtp:25` inside Compose and has a persistent outbound queue. NFS is a backup destination, never a live serving dependency.

## 2. Code boundaries

Use a modular monolith organized by business capability, with Clean Architecture inside each module. Keep strict TypeScript, pnpm workspaces and one lockfile. Each application has its own build and container entry point. See [ADR-0005](architecture/adr/0005-domain-first-modules.md) for the approved change from repository-wide layers.

```text
apps/
  web/              Next.js App Router, pages and client interactions
  api/              NestJS HTTP controllers, guards and SSE
  mcp/              NestJS MCP transport and tool handlers
  worker/           NestJS job processors and schedules
modules/
  <capability>/     Shared server-side business capability
    domain/         Business model and invariants
    application/    Use cases, authorization, ports and transaction boundaries
    infrastructure/ Adapters for persistence, queues and other external systems
    index.ts        Explicit module entry point
packages/
  bootstrap/        Shared HTTP runtime startup for API and MCP
contracts/          Public schemas, wire types and generated API client
locales/            Language JSON grouped by language and feature
templates/          Localized mail templates and the assistant setup prompt
deployment/         Compose, Caddy and operational configuration
docs/               Product, architecture, planning and operating documentation
```

The [capability ownership](#capability-ownership) rules determine actual boundaries; names such as `identity/`, `sites/`, `publishing/` and `media/` are illustrative. `modules/operations/` owns the existing reliable-job policies and adapters. Add modules and internal layers as concrete responsibilities arise. Application-specific code stays with its application. The shared HTTP startup package contains runtime wiring; technical packages do not own business rules or import capability modules.

### Dependency rules

1. **Domain** owns invariants such as protected live versions, legal draft transitions and quota policies. It imports no NestJS, TypeORM, transport, filesystem or queue code.
2. **Application** depends on the domain. A use case receives a validated command and actor context, enforces permission and state, and defines the smallest transaction that preserves its invariants. Define ports for real external dependencies.
3. **Infrastructure** implements those ports. Persistence entities, mappings and migrations stay here. Never return a TypeORM entity as an HTTP response or MCP result.
4. **Presentation** translates HTTP, MCP and worker input into use cases and maps outcomes back to the calling protocol. Each process's NestJS composition root wires real adapters, configuration and lifecycle hooks.
5. **Web** consumes contracts and the generated REST client. It must not import server internals. Keep application permissions authoritative on the server even when a button is hidden.
6. **Application entry points** must not import one another. Server modules and public contracts must not import application entry points. API, MCP and Worker compose the same server use cases in their own processes.
7. **Cross-module access** goes through an explicit public interface. A module cannot import another module's internal files, access its persistence adapters or operate directly on its tables. A consumer can define a port and have the composition root wire it to a provider's public interface. An application can obtain explicitly exported adapters through a module's separate `composition` entry point. Keep the dependency graph acyclic.

Keep a capability's code together rather than creating a class per table or an interface per function. Use an ordinary function for a pure rule. Add a repository operation when a use case needs a particular query, lock or aggregate. Avoid a generic repository framework, duplicate DTO hierarchies and separate services for code that can share one transaction.

### Capability ownership

| Capability          | Owns                                                                                                                                 | Example invariant                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Identity and access | Accounts, credentials, sessions, sign-in history, tokens, challenges, support grants                                                 | A support grant can never authorize a mutation as the customer. |
| Sites               | Names, host reservations, lifecycle, restrictions and the live indexing setting                                                      | An address and initial draft exist when site creation succeeds. |
| Content             | Draft revisions, edit leases, upload sessions, immutable files and references                                                        | A failed batch never replaces the last clean draft.             |
| Publishing          | Versions, previews, live selection, redirects, versioned SEO settings, SEO reports and all shared links, including draft links       | A preview remains tied to its original version.                 |
| Usage               | Limits, reservations, traffic periods, top-ups and analytics                                                                         | Concurrent uploads cannot spend the same free capacity.         |
| Communications      | Preferences, delivery attempts, announcements, notification state and SMTP configuration                                             | Required messages cannot be disabled by a preference.           |
| Operations          | Administrative actions, job reconciliation, audit, customer activity, export requests and archives, recovery records and maintenance | Restoring a backup cannot reactivate permanently deleted data.  |

One business operation may use several capabilities. For example, creating a site checks account capacity, reserves its name and address and establishes the draft in a single database transaction. Coordinate through the owning capabilities' interfaces within that transaction. Do not split the operation into independent network calls.

### Shared ports

The named task introduces each contract; later tasks extend it.

| Port (owner)                                                               | Introduced by |
| -------------------------------------------------------------------------- | ------------- |
| Operation and dispatch (Operations)                                        | T03.03        |
| Authorization context and eligibility, OTP challenge (Identity and access) | T04.01        |
| Effective limits (Usage)                                                   | T04.01        |
| Delivery attempt (Communications)                                          | T04.01        |
| Audit append, `RecoveryLedger` (Operations)                                | T04.01        |
| Account-capacity lock (Usage), activity append (Operations)                | T05.01        |
| Manifest reader (Content)                                                  | T07.03        |
| Shared link issue and revoke (Publishing)                                  | T07.04        |

The independent-storage adapter behind `RecoveryLedger` arrives in T12.02. Until then its entries stay pending in PostgreSQL and are not protected against server loss.

## 3. Interfaces and identity

### Public contracts

| Surface        | Contract                                                                                                                                                                                                                                                                                                                   |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Panel          | HTTPS. Next.js statically generates the landing page and renders interactive dashboards. Use TanStack Query for server state; introduce local shared state only when needed.                                                                                                                                               |
| REST           | `/api/v1/` on the panel origin. Validate DTOs, publish OpenAPI, generate the TypeScript client and check the generated contract in CI.                                                                                                                                                                                     |
| Events         | `/api/v1/events` on the same origin. SSE carries authorized notification and job updates. Derive the recipient only from the session, never from a client-supplied account or channel; scope replay to it and close the stream when the session ends. Reconnect automatically and refresh authoritative state after a gap. |
| MCP            | `/mcp` on the same HTTPS origin, Streamable HTTP and Bearer tokens. Reject plaintext MCP requests. Never substitute a panel cookie for a token.                                                                                                                                                                            |
| Customer sites | HTTP on an HTTP-compatible customer suffix. Match live, draft and preview hosts separately from management routes. Never serve customer files on the panel origin.                                                                                                                                                         |

Use one application error classification across transports. Return a stable English machine code, localized message and actionable context, such as the current revision, remaining quota, invalid paths or retry time. REST distinguishes invalid input, authentication failure, forbidden action, missing resource, state conflict, rate limit and temporary unavailability. MCP maps the same outcomes into structured tool results without leaking another account's data. Use `429` with `Retry-After` for request limits and `503` with `Retry-After` for maintenance.

REST assigns a server-generated `X-Request-Id` to each request and repeats it in each error body as `requestId`. Error messages come from the English or Turkish catalog; messages from internal exceptions and incoming correlation headers are never echoed. Event subscriptions read the opaque `__Host-codomain-session` cookie. The session adapter supplies the recipient and a revocation signal; the event source receives only that recipient and the opaque `Last-Event-ID`, and resolves replay within the recipient's scope. The route rejects all subscriptions until an identity adapter is configured.

Keep wire changes additive within an API version. Test the generated client and the assistant setup prompt against the actual transport. Never put a real credential in a repository template, fixture, URL, telemetry field or error response.

### Account isolation

- A resource outside the effective account is indistinguishable from a missing one: same code, status, message and context (REST `404`). This includes nested IDs such as versions, uploads, leases, jobs and cursors. "Forbidden" applies only to the caller's own resources or channel.
- Return context such as revision, quota or invalid paths only after ownership passes. An unavailable address never reveals who holds it or why.
- Upload transfer uses the panel origin and checks the Bearer token on every request. An upload ID alone grants nothing.
- Cover each surface with a two-account negative test.

| Surface                   | Identity source                                                     | Ownership check                                                                                        | What another account sees                                                                            |
| ------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| REST                      | Panel session cookie, with CSRF and origin checks                   | The use case scopes every lookup to the effective account                                              | `404`, identical to a missing resource                                                               |
| Administrator and support | Administrator session; the grant is held on the server              | Application authorization enforces read-only access and the granted account, including direct requests | Customers never reach these routes; the client never selects the account                             |
| SSE                       | The same panel session                                              | Only the session's own notification and job events, replayed within that scope                         | No events from another account                                                                       |
| MCP                       | Bearer token, authenticated on every request                        | The token covers its owner's sites only; transport and work sessions belong to their token             | A structured not-found result, identical to a missing resource                                       |
| Upload transfer           | Bearer token, authenticated on every request                        | The upload is bound to account, site and issuing token                                                 | The same not-found result                                                                            |
| Private delivery          | Hostname and path; the link host is the capability, with no account | Hostname claim, site, surface, restriction and revocation, all before any file lookup                  | An invalid, revoked or unknown link host returns the standard 404 and reveals nothing about the site |
| Errors                    | Not applicable                                                      | Context such as revision, quota or paths is added only after ownership passes                          | The same code, status, message and context as a missing resource                                     |

### Authorization sequence

1. Authenticate the session or token. Resolve the real actor, effective account, channel, requested operation and target. Treat site IDs, filenames and job IDs as input, never as proof of access.
2. Check account state, site ownership, suspension, maintenance and channel restrictions. Scope every lookup to the authorized account. An active customer token covers all of that owner's sites, not other accounts or panel-only actions.
3. Check the operation's specific constraints: support mode, OTP, rate limit, lease, expected revision, upload state or quota. Recheck mutable authority immediately before committing asynchronous effects.
4. Attribute activity and audit records to the real actor. Keep customer activity, sign-in history, administrative audit and mail metadata separate, with the retention policies in [the product specification](product.md#13-account-lifecycle-privacy-and-export).

**Panel sessions.** Use opaque session identifiers in host-only `Secure`, `HttpOnly`, `SameSite` cookies, CSRF protection on mutations and server-side session records in Redis. Validate the request origin for authenticated browser operations. Do not rely on sibling customer hosts being cross-site. Customer hosts may share the panel's parent domain: use `__Host-` cookie names, bind the CSRF token to the server-side session, match the exact origin and grant no CORS access to customer hosts. Expire sessions and revoke them centrally, including SSE access. Password changes end panel sessions, not independent MCP tokens.

**MCP credentials.** Store only token hashes and metadata. Render the real token into the setup prompt once, in the initial issuance response. Mark sensitive responses non-cacheable. Replaying an issuance request returns confirmation, never the secret. Separate the token identity from the AI work-session identity used for editing leases. Authenticate the token on every request. Bind each MCP transport session and work session to the token that created it; presented with another token they are treated as missing.

**Administration.** Super Admin accounts are local only. A single-use CLI bootstrap token grants 30 minutes of setup-wizard access, not an administrator session. Verify SMTP and email, issue hashed recovery codes and disable bootstrap. Normal sign-in requires password and email OTP. Emergency access uses a password and recovery code. CLI SMTP repair remains available independently of email.

An impersonation grant records both identities, reason, expiry and read-only scope. Require fresh administrator OTP, notify the owner and audit access. Enforce the restriction in application authorization, including direct requests that bypass the UI. Do not expose credentials, bearer tokens or customer mutations through this grant. Bind the grant to the administrator session on the server; the client never selects the customer account. Support may inspect content but never receives draft or preview link URLs.

### Web presentation

Use Tailwind CSS, shadcn/ui, Lucide, React Hook Form, Zod, TanStack Table, Recharts and `next-intl`. Use Zustand only for a demonstrated client-state need. Use Turkish and English resources from `locales/`, with English fallback. Language files, email templates and setup prompts change through Git and deployment. Only dynamic announcement translations live in PostgreSQL.

## 4. Data ownership

| Store                        | Authoritative for                                                                                                                          | Recovery behavior                                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL                   | Accounts, policies, version and file metadata, references, publication pointers, restrictions, usage, critical operation records and audit | Restore a consistent recovery point and apply current deletion records before allowing access.                                      |
| Persistent local filesystem  | Verified content bytes, private in-flight files and short-lived generated archives in distinct areas                                       | Back up referenced permanent bytes. Reconcile temporary work instead of treating it as published content.                           |
| Redis                        | Current panel sessions, BullMQ execution state and disposable coordination or cache data                                                   | Persist across ordinary restarts. Exclude all Redis state from backups; recreate safe work from PostgreSQL after disaster recovery. |
| Independent recovery storage | NFS backup sets, current deletion and security records, separate recovery copies of application keys                                       | Keep keys out of backup sets. Never overwrite current safeguards with older backup state.                                           |

### Relational model and constraints

Use stable opaque identifiers, explicit foreign keys and UTC timestamps. Keep human identifiers such as site names, subdomains and version numbers separate from internal IDs. The table below describes logical records, not a migration script.

| Records                                        | Constraint or access path                                                                                                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account, login identity, credential, MCP token | Unique normalized email and provider identity; lookup by credential hash and owner. Do not merge accounts solely on a matching email.                                           |
| Site, name claim, hostname claim               | Unique normalized name per owner and globally unique hostname claim. Preserve claims through trash and timed address reservations.                                              |
| Draft, lease, upload session, reservation      | One current draft and one current lease generation per site. Bind uploads to account, site, draft, revision, lease generation and issuing token. Index expiry for cleanup.      |
| Blob, snapshot, file entry                     | Unique `(account, SHA-256)` and `(snapshot, case-sensitive path)`. Multiple entries may reference a blob. Retain references from drafts and trash.                              |
| Version, publication, shared link              | Unique `(site, version number)`. Never reuse numbers. A live pointer identifies a version of that site. Link records identify their target and revocation state.                |
| Limits, traffic period, usage                  | Resolve each setting independently. Key usage by stable account/site and UTC period, never by changeable hostname. Keep pending traffic policy separate from the active period. |
| Operation, dispatch, delivery attempt          | Unique actor-scoped idempotency key and request fingerprint. Index work by state and next eligible time. Keep external delivery outcomes distinct from local job completion.    |
| Audit, activity, sign-in, notification         | Index by authorized subject and occurrence time. Expire each record type independently. No panel or MCP edits to administrative audit.                                          |

Versioned settings include SPA mode, redirects and explicit sitemap routes. A settings-only change can produce a new version with the same file references. Site-wide indexing policy and the current address are resolved separately and survive rollback. A version description may change without mutating its snapshot.

### TypeORM and concurrency

Use **TypeORM only**, including migrations. Use mapped entities, repository operations, typed find options, transaction-scoped managers, supported lock options and schema APIs. No hand-written SQL, raw predicates, raw query escape hatches or SQL strings in migrations. Review generated migrations against this rule. Set `synchronize: false` in production.

Use database constraints as the final guard against races. For a mutation touching several records, lock only the necessary rows, always in this order:

1. Operation or idempotency record.
2. Account capacity: a row separate from account state and tokens. Required to change reserved bytes, usage, site slots or a set of file references.
3. Account restriction, token and support-grant rows. Mutations take shared locks; revocation, deactivation, suspension and deletion update exclusively, then cancel pending work in later transactions.
4. Sites in ID order.
5. Draft, then lease.
6. Version rows.
7. Publication state.
8. Upload session, reservation, blob, file reference and link records.
9. Appended dispatch, audit, activity, notification and recovery entries.

Rows of one kind lock in ascending ID order. Keep traffic counters out of these transactions; when both are locked, lock the pool before the site. Do not lock account capacity for an unrelated read. Check the expected revision and affected-row count on conditional writes. A conflict requires a fresh read, not a silent overwrite.

Keep database transactions short. Never hold one during an upload, scanner call, SMTP exchange, backup or full filesystem copy. Where a required constraint or lock cannot be expressed through supported ORM APIs, revisit the model and demonstrate the replacement with real PostgreSQL tests.

## 5. Drafts and uploads

The **lease** identifies the current writer. The **revision** identifies the content that writer observed. The **reservation** protects capacity. Possession of any one is insufficient to commit.

```mermaid
sequenceDiagram
    participant AI as AI client
    participant MCP as MCP server
    participant DB as PostgreSQL
    participant W as Worker
    participant FS as Private storage
    AI->>MCP: Manifest, hashes, lease and expected revision
    MCP->>DB: Validate ownership and reserve additional bytes
    DB-->>MCP: Upload ID and missing files
    MCP-->>AI: Transfer plan and five-minute start or commit deadline
    opt Missing files
        AI->>MCP: File bytes
        MCP->>FS: Stage under upload ID
    end
    AI->>MCP: Explicit commit with idempotency key
    MCP->>DB: Record operation and dispatch intent
    MCP-->>AI: Job ID
    W->>FS: Verify hashes, inspect files and scan new content
    W->>DB: Recheck authority, lease, revision and quota
    alt All checks pass
        W->>DB: Swap draft snapshot and reconcile reservation atomically
    else Rejected, cancelled or stale
        W->>DB: Release reservation and preserve last clean draft
    end
```

### Admission and transfer

- Validate every manifest path, type, depth, count and size before transfer. Return all detectable violations together. Resolve paths against the manifest, not arbitrary client-supplied filesystem locations.
- Resolve verified hashes only within the owner. Under lock, compare unique byte totals before and after the whole batch for the account and separately for a capped site. Credit only last-reference removals, including references in trash. Reserve each positive delta against capacity after other reservations. Never lend pending savings to another operation. In the same transaction, the upload session records references to every already stored file it will use, so cleanup cannot remove it before commit. Recompute both deltas under lock at commit and reject any unauthorized increase. Check physical staging space separately.
- Use the current effective limits at admission. Keep those limits for the admitted operation, but recheck authorization and concurrent changes at commit. New traffic periods follow their separate UTC rules.
- Within five minutes of preflight require the first transfer, or explicit commit if no bytes are missing. That event starts the default 30-minute processing clock. Persist the deadline; reconnects and retries cannot extend it. Expire abandoned sessions and release reservations. Both paths require explicit commit and reference validation.
- Scope resume to the original active token and upload ID. Keep verified complete files, restart partial files and return the missing list. The lease normally expires after 15 minutes of inactivity; an active upload protects it through its original processing deadline.

### Commit and cleanup

Stage bytes outside every public root. Verify the digest, content policy and ClamAV result before promoting a file to the account's immutable content store. A scanner outage may delay work until the deadline; it must never convert an unscanned file to a clean one.

Write complete verified files before committing references. Use atomic filesystem operations on the same volume. A database rollback may leave an unreferenced file, but must never expose a partially written file. Reconcile orphans only after checking live references, drafts, trash and in-flight work. Cleanup takes the account-capacity lock, rechecks, marks the blob, commits, removes the file and then removes the record, so a committed reference never points at a missing file. A completed commit changes the draft pointer, revision, usage and job outcome together.

On release or expiry, fence the old writer using the lease generation. If the owner allows an already-running operation to finish, authorize that operation alone and wait before granting the next lease. Revocation or suspension takes precedence: block late commits, cancel pending work and reclaim temporary resources. The final commit holds shared locks on the token and restriction rows, so it either completes before a revocation or is rejected. A network disconnect alone is not a cancellation.

## 6. Publication and rollback

Keep **snapshot creation** and **public selection** as separate durable steps, even when the customer requests direct publication in one command.

| Step    | Commit boundary                                                                                                                                                                                        | If the step fails                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Capture | Validate root `index.html`, expected draft revision and versioned settings. For a new version, allocate a monotonic number, create a preview, rotate the draft and retire its link and lease together. | Keep the previous draft, version set and live selection.                                 |
| Retain  | Within the same capture transaction, move the oldest eligible non-live version to trash if normal retention requires it.                                                                               | Roll back the capture as a whole. Never evict the current live version.                  |
| Prepare | Verify snapshot references and availability of the selected content. Schedule non-blocking SEO analysis separately.                                                                                    | Keep the successful version and its preview. Continue serving the previous live version. |
| Publish | Check authority and target state again. Switch the live pointer and expire only the selected version's preview in one transaction.                                                                     | Leave the prior publication and preview access unchanged.                                |

An unchanged draft reuses its matching retained version without rotating the draft or spending a slot. A revoked preview never becomes valid again. Publishing a retained version bypasses capture. Rollback is a new choice of an existing version, not a new snapshot.

For save-before-reset or save-before-rollback, resolve the requested target to a stable version ID before saving. Under the same lock as capture, check capacity and the normal eviction candidate. If saving would remove that target, reject before allocating a number, rotating the draft, moving a version or changing publication. Do not silently evict a different version. Verify the target content first, then commit the save, the draft replacement and, for rollback, the live switch in one transaction. A failure changes nothing.

For example, if V4 is live, V5 is under review and the draft contains later work, publishing V5 must leave that draft untouched. Rolling back to V4 also keeps it unless the customer explicitly chooses replacement. Before overwriting unversioned changes, require a decision to save, discard or cancel.

Treat publication selection and serving eligibility separately. Quota exhaustion, suspension, pending deletion and maintenance can deny access without rewriting content. Clearing one restriction must not override another. Restoring a trashed site or cancelling owner deletion does not automatically republish it.

## 7. Static delivery and traffic

### Request path

1. Caddy classifies the host and removes any client-supplied internal routing metadata. The private resolver maps the normalized hostname and path to a site, surface and permitted snapshot. Reject invalid hosts, revoked links and blocked requests before resolving redirects or files. Serve the resolver on a listener or path that Caddy never exposes publicly. A request path never becomes a filesystem path, and storage keys are partitioned by account.
2. Apply the [product routing order](product.md#10-serving-analytics-and-search-visibility). Managed robots and sitemap paths bypass redirects. After exact resolution fails, detect case-only file or directory matches in the manifest before SPA fallback. Never serve the differently cased path. Keep a custom 404 response at status 404.
3. Resolve the logical path through that snapshot's manifest. Return an internal content reference and response policy, a managed response, a redirect or an error. Never expose a filesystem root, private upload, arbitrary digest lookup or directory listing.
4. Caddy serves verified bytes from a read-only mount. Preserve the logical file's type and download disposition even when the stored name is a digest. Apply range, compression and indexing policy. Only live assets with a verified content hash in the URL qualify for immutable caching. Revalidate other live responses against the selected representation before returning 304, including after rollback. An internal digest filename alone is insufficient. Draft and preview policies override asset defaults.

Use per-request eligibility checks so a renamed site, expired preview or changed live pointer takes effect without regenerating a full proxy configuration. Keep management cookies, authorization headers and share-link secrets out of customer responses and request logs. A resolver failure must not fall through to unrestricted file serving.

### Accounting boundary

The quota check and byte measurement belong to the delivery path. The 15-minute reporting job cannot enforce a live limit. Associate each admitted transfer with its account, site, UTC period and surface. Count actual outgoing content bytes after compression, including partial transfers and downloads. Do not count an untransferred body on a 304, a browser cache hit or the quota error page.

Update the applicable site and pool counters together. Once exhausted, deny new requests while allowing previously admitted transfers to finish and recording their overage. Emit threshold events without double-counting retries. Keep the stable site ID across address changes and preserve prior periods when policy changes.

**Implementation check:** prove the Caddy integration can report transferred bytes and enforce the next admission under concurrent transfers, disconnects and process restarts. A pre-request authorization callback alone cannot measure response bytes. Delayed access-log imports alone cannot provide immediate blocking. Validate this boundary before selecting the final metering implementation.

The [F-032 feasibility fixture](features/F-032-delivery-feasibility/delivery-record.md) confirms that the pinned Caddy access log measures normal encoded and Range response bodies, but does not expose progress on an open response and can omit a response interrupted by a process kill. T09.03 must verify a delivery-path accounting and admission design; importing completion logs alone cannot satisfy this requirement.

Aggregate analytics separately. Count successful HTML page requests, exclude identifiable bots from page views and retain their request and traffic usage. Run static SEO analysis per immutable version; never rewrite a snapshot to improve a score.

## 8. Background work and events

Use BullMQ through `@nestjs/bullmq` with persistent Redis for execution. PostgreSQL records critical intent and results. It is not a competing work queue. Keep email, notification, file processing, publishing, backup, cleanup, export and analytics jobs independently observable and configurable.

### Reliable dispatch

1. Validate the mutation's idempotency key and request fingerprint within the actor and operation scope. MCP callers supply the key. All Dashboard mutations use one shared idempotency policy and automatically generated keys (00.172). The scope is the effective account, real actor and operation. A matching replay returns progress or the recorded result only after authentication, ownership and restrictions are checked again. Reject conflicting input.
2. In the same TypeORM transaction as the business change, write the critical operation and a dispatch record. Commit before submitting to Redis. If submission fails, a reconciler can find and resubmit undispatched work.
3. Use the operation ID as a stable queue identity. A processor checks current state and claims the operation before side effects. Recheck the claim and authorization when committing. Multiple deliveries must not create multiple publications or release the same reservation twice.
4. Persist the outcome before acknowledging completion. A restart can distinguish completed work, safe retries and uncertain external effects. Retain idempotency records until 24 hours after completion; never expire a running operation's key.

Use bounded retries for transient failures. Distinguish a known failure from an unknown result: for example, a worker crash after SMTP acceptance must not cause blind duplicate delivery. No retry can extend an upload deadline or the validity of a verification code.

### Notifications, mail and exports

- Persist customer-visible notification state before sending an SSE update. Treat events as prompts to refresh, not the only copy of state. Recheck recipients, account status and preferences at delivery, including for scheduled static audiences.
- Use the single active SMTP configuration. Test replacement settings before activation. Keep SMTP fields encrypted and credentials out of queue payloads. Fetch protected delivery material only when needed; exclude message bodies and secrets from operational logs.
- For exports, enforce OTP and frequency at request time. Recheck site restrictions and account state when building and downloading. Store prepared archives outside public site storage. Provide an owner-authorized Dashboard download, not a direct email URL. Enforce the earlier of archive expiry and permanent deletion even if cleanup is delayed.
- Invalidate access to affected archives when restrictions change, before asynchronous cleanup. Rebuild a narrowed export under the original request and deadline without spending another allowance. Filter files and metadata, recheck scope before exposing the replacement and discard stale worker results.
- Separate user communication from administrative audit. Record real actor, outcome and redacted changes for privileged operations. Never record raw tokens, session identifiers, OTPs, verification links or encryption keys.

## 9. Deployment and operations

**Build once, deploy by commit.** GitHub Actions runs quality checks. The server builds the images once from the approved commit and tags them with it; no image is published. Production deployment requires manual authorization. Upgrades require a verified pre-deployment backup and compatible rollback target.

For first installation, verify the target has no existing data or release. An inaccessible volume is not evidence of emptiness. Skip the prior-release checks only on a verified empty installation. Keep public access closed on failure. Verify a full backup after bootstrap before opening registration.

1. Verify target configuration, disk space, NFS mount, required secrets and image identities. Check schema compatibility with both the incoming and previous release.
2. Coordinate migrations through one controlled TypeORM migration step. Prefer additive changes before removing obsolete fields. Do not assume reverting an image reverses a data migration.
3. Drain affected workers and stop accepting conflicting mutations when necessary. Keep serving healthy customer sites during ordinary management updates. Use independent maintenance switches for affected services only.
4. Start updated containers and check readiness, dependency connectivity, queue progress, panel access and representative customer delivery. On failure return to a compatible prior release. If schema compatibility is lost, use the recovery procedure rather than an unsafe automatic downgrade.

Use health checks, graceful shutdown and restart policies. Distinguish process liveness from readiness to perform work. For example, scanner unavailability blocks file approval, not existing clean publications. Loss of NFS blocks new backups, not normal site reads. Missing identity or authorization state must not grant access.

Provide integrated Super Admin visibility into CPU, memory, disk, containers, database and Redis availability, queue backlog and failures, API/MCP latency, SMTP, TLS expiry and last successful backup. Correlate requests, jobs and outcomes with non-secret identifiers. Alert administrators on critical failures.

## 10. Backup and recovery

The recovery targets are **24 hours RPO** (maximum target data loss) and **8 hours RTO** (target restoration time). Use the [backup schedule and retention policy](product.md#15-deployment-backup-and-recovery). Measure recovery on a clean VPS during initial production setup.

### Consistent recovery points

- Verify the configured NFS mount before writing. Fail and alert instead of using the local directory underneath an unavailable mount.
- Pair a consistent PostgreSQL backup with the immutable files referenced by that point in time. Retain those files until copying and verification finish. Include required configuration, TLS material and audit history. Record the release, schema version, parent backup and checksums in the recovery manifest.
- Compress and deduplicate full and incremental sets. Do **not** add backup-file encryption. Protect the share with restricted access. Fields encrypted in PostgreSQL stay encrypted. Keep application encryption keys out of Git and backup sets; provide them read-only through Docker Compose Secrets and maintain independent, versioned recovery copies.
- Validate checksums, file integrity and incremental dependencies after each backup. Prune only data no retained restore point needs. Notify administrators on failure. Integrity checks do not prove a successful full restore.
- Preserve permanent account, site and version deletion IDs in a separately protected, current record without customer content or personal details. A version entry also carries its number. Retain each entry until the last backup containing the deleted data expires.
- Protect current security changes independently of the production database and dated backups. Record affected IDs, ordered restrictions and lifts, and credential invalidations, never raw credentials. Include token revocations and deactivations, share-link revocations, account and site suspensions, pending owner deletion, password changes and consumed recovery codes. Ensure a completed change survives server loss; gaps or unavailable records must block affected access until reconciled.
- Both kinds go through the `RecoveryLedger` port. The use case writes a pending entry in the same transaction as the change; after commit the Worker appends it to independent recovery storage and marks it protected. Appends are ordered and idempotent. Permanent deletion ends access and restore at once, and destroys rows and bytes after its entry is protected.
- If independent recovery storage is unavailable, revocations, suspensions, password changes and deletions take effect immediately and are shown as pending protection. A change still pending when the server is lost can be undone by a restore.

### Restore sequence

Full restoration uses the CLI. Scoped account, site or version restoration uses the Super Admin panel. Require appropriate authentication, preview the impact and audit the real operator. Before replacement, back up existing state incrementally or take a full backup if there is no usable base. Skip the pre-restore backup only for a verified empty target.

1. Isolate the affected scope from serving and writes. Resolve the selected date into a verified full and incremental chain. Confirm compatible images and access to the required key versions. For full restore, keep the closed state outside the database and volumes being replaced, so a restart stays closed, and keep a restore log on independent recovery storage: operation, operator, recovery point, step and result. Import it into audit after the switch-over.
2. Restore database records and referenced files into an isolated working area. For scoped restoration, reconcile only the selected ownership boundary and its dependencies. Do not overwrite unrelated accounts. A scoped restore replaces the selected scope after an impact preview and a backup of the current state; the preview lists what will be lost, and the replacement commits in one transaction. A result above a current limit is allowed and shown as overage.
3. Apply the **current** independent deletion records. Remove permanently deleted content before exposure. A restore never lowers a site's next version number: keep the highest of the restored value, the current value where one exists, the number kept when a scoped account restore removed the site, and the numbers in deletion records. If the deletion records are unavailable or inconsistent, hold the affected restoration for reconciliation.
4. Reconcile the restored scope with the current independent security records. Reject superseded credentials and keep unverified access closed. Check hostname ownership, references, publication state, quota usage and link validity. Never reassign an occupied hostname. A full restore invalidates all restored draft and preview links. A scoped restore does the same for the links in its scope. Preserve any previous state for rollback if validation fails.
5. Start with fresh Redis state on full recovery. Rebuild caches, require fresh sign-ins and reconstruct only verified repeatable work from PostgreSQL. Never replay old mail, OTPs or operations with unknown outcomes. Do not flush unrelated users' sessions for a scoped content restore.
6. A full restore switches over with one atomic change of the active database and content volume, recorded in the restore log. Access stays closed and the previous volumes are kept for rollback until acceptance. Verify access and representative content before reopening traffic. Record the recovery point, measured data loss, duration and result. Report progress and failures to the operator.

## 11. Verification and release gates

Use strict TypeScript, ESLint, Prettier, dependency direction checks, raw SQL prevention, dependency vulnerability and secret scanning. Review for Clean Code, SOLID, KISS, DRY and YAGNI. Require at least **80% coverage of changed executable production lines** and test critical behavior regardless of the percentage. Failed required checks block merge and deployment.

| Risk                 | Required evidence                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Boundary drift       | CI rejects prohibited layer imports, framework dependencies in domain code, server imports in Web or public contracts, application-to-application imports, module-to-application imports, cross-module internal imports and dependency cycles. Review table ownership separately. Static checks also reject hand-written SQL, including in migrations. See the [quality profile](quality-profile.md#engineering-gates) for enforcement status. |
| Concurrent ownership | Real PostgreSQL with independent connections: race two creates for the same address or last site slot, and two uploads for the last free bytes. Only valid capacity may commit.                                                                                                                                                                                                                                                                |
| Stale edits          | Revoke or rotate a lease during processing, then let the old worker finish. Its write must fail; the clean draft and accounting remain correct.                                                                                                                                                                                                                                                                                                |
| Publication failure  | Interrupt before capture, after capture and at the live switch. Verify draft identity, retained versions, preview validity and previous publication at each boundary.                                                                                                                                                                                                                                                                          |
| Duplicate delivery   | Interrupt after database commit, after enqueue and after side effects. Verify safe recovery, no duplicate mutation and no blind replay of uncertain messages.                                                                                                                                                                                                                                                                                  |
| Real delivery        | Exercise Caddy compression, Range, conditional requests, SPA routing, revoked links, cache policies and quota crossing with concurrent transfers.                                                                                                                                                                                                                                                                                              |
| Access separation    | Test customer isolation, support read-only mode, bootstrap expiry, token replay, panel-only actions, session termination and SSE revocation.                                                                                                                                                                                                                                                                                                   |
| Data recovery        | Restore a chain containing a subsequently deleted account and a completed external operation. Verify neither returns. Measure initial clean-VPS recovery against both targets.                                                                                                                                                                                                                                                                 |
| User journey         | Verify the [V1 acceptance scenarios](product.md#17-v1-acceptance-scenarios), including a real MCP connection from a scripted client.                                                                                                                                                                                                                                                                                                           |

Use Jest or Vitest for policy tests, Testing Library for UI behavior, Supertest for HTTP contracts, Testcontainers for PostgreSQL and Redis integration, and Playwright for browser journeys. A passing unit suite does not substitute for production-like delivery, real client or recovery evidence.
