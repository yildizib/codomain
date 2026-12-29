# F-024 · T01.01a — Ownership map

[Plan](plan.md) · [Checklist](tasks.md) · [Architecture](../../architecture.md) · [Capability ownership](../../architecture.md#capability-ownership) · [Shared ports](../../architecture.md#shared-ports)

Every entry point reaches state through application use cases. A use case authorizes, owns the transaction and calls infrastructure. Another module's records change only through that module's use case or port, inside the caller's transaction when one invariant spans both ([dependency rules](../../architecture.md#dependency-rules)). There are seven modules and no delivery module: delivery is a read path over Sites and Publishing, and traffic belongs to Usage.

In the tables below, **Web** means the browser reaching the use case through REST or SSE.

## 1. Entry points

| Entry point                              | Identity it resolves                                                                         | Reaches state through                                                                  | Architecture                                                               |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `web`                                    | None of its own; the browser's panel session                                                 | REST and SSE only, never the database                                                  | [Runtime topology](../../architecture.md#1-runtime-topology)               |
| `api` REST and SSE                       | Panel session for a customer or administrator; the bootstrap token for the setup wizard only | Application use cases                                                                  | [Interfaces and identity](../../architecture.md#3-interfaces-and-identity) |
| `api` internal resolver, called by Caddy | Hostname and path; the link host is the capability; no account                               | Read-only delivery query over Sites and Publishing, then the Content manifest reader   | [Request path](../../architecture.md#request-path)                         |
| `mcp`                                    | Bearer token, plus a separate work-session identity for editing leases                       | The same use cases; never through REST                                                 | [MCP credentials](../../architecture.md#authorization-sequence)            |
| `worker`                                 | The actor context recorded with the operation, rechecked before commit                       | The same use cases                                                                     | [Reliable dispatch](../../architecture.md#reliable-dispatch)               |
| `cli` (Worker image, run on the host)    | Host operator                                                                                | The same use cases: bootstrap token, SMTP repair, administrator recovery, full restore | [Runtime topology](../../architecture.md#1-runtime-topology)               |

## 2. Modules, records and use cases

Each record has exactly one owning module. Reservations belong to Usage; Content stores only their IDs and calls the Usage port.

### Identity and access

Records: accounts, login identities, credentials (password, Google link), policy acceptance, sessions (Redis), sign-in history, MCP tokens, challenges and OTP, support grants, administrator recovery codes, bootstrap token.

| Use cases                                                                                  | Called by                           |
| ------------------------------------------------------------------------------------------ | ----------------------------------- |
| Register, accept policies, verify email, sign in and out, reset password, link Google, OTP | Web                                 |
| List and end sessions; issue, rename, deactivate, reactivate and revoke MCP tokens         | Web only                            |
| Authenticate assistant token                                                               | MCP                                 |
| Bootstrap setup, manage administrators, start and end a support grant                      | Web; CLI for bootstrap and recovery |
| Request and cancel account deletion                                                        | Web only                            |
| Execute due permanent deletion, expire challenges                                          | Worker                              |

### Sites

Records: sites, name claims, hostname claims, lifecycle state, restrictions, the live indexing setting.

| Use cases                                                                                                        | Called by           |
| ---------------------------------------------------------------------------------------------------------------- | ------------------- |
| Create (with address and empty draft), list and find owned, rename name or address, edit metadata, move to trash | Web, MCP            |
| Restore from trash, early permanent delete                                                                       | Web only            |
| Suspend, lift, administrator deletion                                                                            | Web (administrator) |
| Purge expired trash, release reserved addresses, expire suspensions                                              | Worker              |

Creating a site spans Identity (account state), Usage (site slot), Sites and Content (draft) in one transaction.

### Content

Records: draft revisions, edit leases, upload sessions, blobs, snapshots, file entries, file references.

| Use cases                                                                                    | Called by                       |
| -------------------------------------------------------------------------------------------- | ------------------------------- |
| Acquire, renew and release a lease; preflight a batch; receive files; commit, resume, cancel | MCP                             |
| Read draft status, manifest and files                                                        | MCP; Web for support inspection |
| Force-release a lease, cancel running work                                                   | Web                             |
| Verify, scan and commit a draft; expire sessions; reclaim orphans                            | Worker                          |

The first clean upload commit issues the draft link through the Publishing port, inside Content's transaction. Capture and reset rotate the draft and lease through a Content port, inside Publishing's transaction.

### Publishing

Records: versions, publications (live selection), previews, all shared links including draft links, redirects, versioned settings, SEO reports.

| Use cases                                                                                                                        | Called by                                 |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Capture a version, publish, roll back, unpublish, request and revoke links, change a description, reset the draft from a version | Web, MCP                                  |
| Delete and early-purge versions; restore a trashed version                                                                       | Web only                                  |
| Expire version trash                                                                                                             | Worker                                    |
| Resolve host and path to surface and snapshot                                                                                    | Caddy through `api`                       |
| Analyze SEO                                                                                                                      | Web and MCP on demand; Worker per version |

### Usage

Records: limits and overrides, reservations, traffic periods and counters, top-ups, analytics, usage.

| Use cases                                             | Called by                                                                                 |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Query usage, limits and alerts                        | Web, MCP                                                                                  |
| Check capacity; reserve, reconcile and release        | Inside other modules' use cases                                                           |
| Admit and measure a delivery                          | Delivery path ([metering is proven in T03.05](../../architecture.md#accounting-boundary)) |
| Change defaults, overrides, traffic model and top-ups | Web (administrator)                                                                       |
| Aggregate analytics, roll periods, detect thresholds  | Worker                                                                                    |

### Communications

Records: preferences, delivery attempts, announcements, notification state, SMTP configuration.

| Use cases                                                                                | Called by                                |
| ---------------------------------------------------------------------------------------- | ---------------------------------------- |
| List, read and delete notifications; set preferences                                     | Web; SSE from `api`                      |
| Attach quota notices to tool results                                                     | MCP                                      |
| Draft, schedule and resurface announcements; configure and test SMTP; resend failed mail | Web (administrator); CLI for SMTP repair |
| Send mail, fan out notifications, retry, clean metadata                                  | Worker                                   |

### Operations

Records: operation and dispatch records, administrative actions, audit, customer activity, export requests and archives, deletion and security records (through `RecoveryLedger`), restore log, maintenance switches.

| Use cases                                                     | Called by                                        |
| ------------------------------------------------------------- | ------------------------------------------------ |
| Read job status, cancel                                       | Web, MCP                                         |
| Read activity                                                 | Web, MCP                                         |
| Request and download an export                                | Web only                                         |
| Append audit; append activity; write a recovery entry         | Every mutating use case, through the ports below |
| Health, maintenance switches, scoped restore                  | Web (administrator)                              |
| Reconcile dispatch, build and rebuild exports, back up, clean | Worker                                           |
| Full restore                                                  | CLI                                              |

## 3. Shared ports

The owning task introduces the contract and later tasks extend it additively. Where the owning task is also the first consumer, it defines the contract before its first use. Each port is used through application use cases only.

| Port                                  | Owning module       | Owning task                                        | First consumer                    | Contract at first use; later extensions                                                                                                                                                                                                      |
| ------------------------------------- | ------------------- | -------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operation and dispatch                | Operations          | T03.03                                             | T03.03                            | Real actor, effective account, channel, credential ID, key, fingerprint, state, outcome                                                                                                                                                      |
| Authorization context and eligibility | Identity and access | T04.01                                             | T04.01                            | Real actor, effective account, channel, credential ID, work-session ID, operation, target, nullable support grant; account state check. T06.01 fills token fields, T11.01 the grant, T05.01 adds site state, T11.02 adds restriction writers |
| Effective limits                      | Usage               | T04.01                                             | T04.02 (sessions), T05.01, T06.01 | Global default and account override lookup. T11.02 adds administrator editing                                                                                                                                                                |
| OTP and challenge                     | Identity and access | T04.01                                             | T04.02, T04.03                    | Issue, replace, verify, attempt limit                                                                                                                                                                                                        |
| Delivery attempt and notification     | Communications      | T04.01                                             | T04.01 (verification mail)        | Attempt record with unknown outcome, no bodies or secrets. T10.02 adds notification state; T11.03 adds announcements and SMTP administration                                                                                                 |
| Audit append                          | Operations          | T04.01                                             | T04.03                            | Append-only record committed with the change. T11.01 adds viewing, retention and support attribution                                                                                                                                         |
| `RecoveryLedger`                      | Operations          | Contract: T01.02. Port and pending entries: T04.01 | T04.01 (password change)          | Ordered pending entry written in the changing transaction; no adapter yet. T12.02 adds the adapter and appends all pending entries; T12.03 proves restore                                                                                    |
| Account-capacity lock                 | Usage               | T05.01                                             | T05.01                            | Separate capacity row and the [global lock order](../../architecture.md#typeorm-and-concurrency). T07.02 adds bytes                                                                                                                          |
| Customer activity append              | Operations          | T05.01                                             | T05.01                            | Time, type, source, site, outcome, explanation. T10.02 displays it                                                                                                                                                                           |
| Manifest reader                       | Content             | T07.03                                             | T07.04                            | Lookup by owner and snapshot ID, exact and case-only path match; no lookup by digest. Later users: T08.03, T09.02, T10.03, T11.01                                                                                                            |
| Shared link issue and revoke          | Publishing          | T07.04                                             | T07.04                            | Surface, target, revocation; identifiers never reused. T08.01 adds previews                                                                                                                                                                  |

`RecoveryLedger` writers follow data ownership: the module that changes a record writes its entry, and Operations owns only the port ([failure walkthrough](../F-025-failure-and-recovery/failure-walkthrough.md#6-recovery-records)).

| Writer module       | Entries                                                                                                                                                       | Tasks                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Identity and access | Password changes, consumed recovery codes, token revocation and deactivation, account suspension and lift, pending owner deletion, permanent account deletion | T04.01, T04.03, T06.01, T10.03, T11.02 |
| Sites               | Site suspension and lift, permanent site deletion                                                                                                             | T05.02, T11.02                         |
| Publishing          | Share-link revocation, permanent version deletion with its number                                                                                             | T07.04, T08.01, T08.02                 |

Content and Content-owned rotation write no entries of their own: draft links are Publishing records, and Content calls Publishing inside its transaction. Communications and Usage write none.

## 4. Register order

All ports above exist before their first consumer's start condition in the [task register](../../tasks.md). Phases 04 to 06 write pending entries that stay in PostgreSQL until T12.02; no production release precedes Phase 14.
