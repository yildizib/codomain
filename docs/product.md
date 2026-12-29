# Codomain — Product vision and scope

**Codomain lets individuals, freelancers and small businesses create, review and publish static websites through their own AI assistants.** A customer can ask for a change, send a client a fixed preview and publish exactly what the client approved, even if work on the next version has already started.

This is the V1 product specification. It describes required behavior, not implementation or deployment status. References such as `00.056` identify Phase 00 decisions. Amendments K01–K20 take precedence over earlier wording. Limits are defaults unless stated otherwise.

On 2026-12-15 the owner decided the responses to registration, password reset and verification resend. Request rate limits, support link visibility, the restricted-site visitor page, pending protection and restore behavior are a PO decision under delegated owner authority, 2026-12-15.

On 2026-12-29 the owner removed Gemini CLI from the V1 clients in decision `00.238`, because Google no longer serves it to individual users.

Later on 2026-12-29 the owner decided that V1 has no client-specific settings. Codomain gives one set of MCP connection details that works for any assistant, and each assistant configures itself from them. This replaces the list of named clients and the tested template per client; decision `00.238` is kept as history.

**Find a requirement**

- **Getting started:** [Customer journey](#1-the-customer-journey) · [V1 scope and addresses](#2-v1-scope-and-addresses) · [Account access](#3-account-access-and-security)
- **Publishing:** [Sites](#4-sites-names-and-addresses) · [Draft, preview and live](#5-draft-preview-and-live) · [Version history](#6-version-history-and-retention) · [Uploads](#7-editing-and-upload-integrity) · [Supported content](#8-supported-content)
- **Hosting:** [Quotas](#9-storage-traffic-and-usage-limits) · [Serving, analytics and SEO](#10-serving-analytics-and-search-visibility)
- **Customer controls:** [Dashboard and MCP](#11-customer-dashboard-and-mcp) · [Notifications and email](#12-language-notifications-and-email) · [Privacy and export](#13-account-lifecycle-privacy-and-export)
- **Operations:** [Administration](#14-super-admin-and-operations) · [Deployment and recovery](#15-deployment-backup-and-recovery) · [Engineering](#16-engineering-and-release-requirements) · [Acceptance scenarios](#17-v1-acceptance-scenarios)

## 1. The customer journey

An architect wants a website for Atlas Architecture. They should never need to learn FTP, Git, hosting administration or deployment pipelines.

1. **Register.** The architect accepts the current terms and privacy policy, verifies their email and signs in.
2. **Choose an address.** They create Atlas Architecture and reserve `atlas.codomain.example` in one step.
3. **Connect an assistant.** They issue a token and give their assistant the setup prompt. The assistant configures the connection, tests it and discovers the site by name.
4. **Build and refine.** “Build a portfolio with a home page, project gallery and contact page.” The assistant prepares static files locally. Codomain checks the upload and returns a working draft link. “Enlarge the logo” updates the same link after validation.
5. **Share a version.** “Give me a preview for my client.” The client sees a fixed snapshot, V5. The architect can continue editing the next draft without changing V5.
6. **Publish the approved work.** “Publish V5.” Visitors see V5 at the public address. The V5 preview expires, and the newer draft remains intact.
7. **Recover.** “Put V4 back online but keep my draft.” Rollback changes the live version without creating another version or discarding the draft.

The same workflow supports a personal portfolio, a freelancer managing several customer sites or a restaurant owner updating a menu. Customers control publication, access and recovery from the Dashboard as well as through their assistant.

## 2. V1 scope and addresses

_Decisions: 00.001–003, 00.131, 00.238, 00.256, K10._

V1 hosts static output on platform subdomains. The customer supplies the AI assistant. Codomain supplies the hosting, validation, version history, sharing links and publishing controls. The Model Context Protocol (MCP) connects the assistant to those controls.

| Surface             | Illustrative address                                          | Contract                                                      |
| ------------------- | ------------------------------------------------------------- | ------------------------------------------------------------- |
| Customer Dashboard  | `https://panel.codomain.example`                              | Authenticated account and site management                     |
| Super Admin         | `https://panel.codomain.example/admin`                        | Separate administrator access                                 |
| REST API and events | `https://panel.codomain.example/api/v1/` and `/api/v1/events` | Versioned API and server-sent events (SSE)                    |
| MCP                 | `https://panel.codomain.example/mcp`                          | Streamable HTTP with Bearer authentication; reject plain HTTP |
| Draft               | `http://draft-abc123.atlas.codomain.example`                  | Latest clean work at a shareable link                         |
| Preview             | `http://pr-xyz789.atlas.codomain.example`                     | One fixed version                                             |
| Live                | `http://atlas.codomain.example`                               | Selected public version                                       |

These hostnames are examples. Caddy and Let's Encrypt provide HTTPS on the panel origin, including the API and MCP. Customer live, draft and preview hosts use HTTP in V1. The customer suffix must permit HTTP; an HSTS-preloaded suffix such as `.dev` is unsuitable.

**Outside V1:** custom domains, DNS ownership verification, customer certificate uploads, custom-host serving, domain purchases and paid certificate services. These are candidates for V2 or later. V1 does not provide a customer server runtime, database, build service or server-side rendering. The assistant may build a React, Vue or Angular site locally and submit its static output.

## 3. Account access and security

_Decisions: 00.004–021, 00.089, 00.173–184, 00.257, K04–K05._

### Registration and sign-in

- Registration is free and open. Record acceptance of the current terms and privacy policy separately for password and Google registration.
- Registration with an email that already has an account is rejected with the generic validation message "Please enter a valid email address" (Turkish: "Lütfen geçerli bir e-posta giriniz."). Do not state that an account exists and send no email for this case.
- The sign-in and password-reset links are always visible on the registration form.
- Password reset and verification resend always show the same neutral confirmation. Send the link only if the account exists.
- Rate-limit registration, password-reset requests and verification resend separately, each defaulting to 10 attempts per IP address per hour. Password-reset requests and verification resend also default to three attempts per email address per hour, counted separately. Over the limit, answer `429` with `Retry-After` without revealing whether an account exists. Super Admins can configure the values.
- Accepted residual risk (owner decision): the registration response for an existing account still differs from that for a new address, so account existence can be inferred there. Existing abuse controls and these rate limits mitigate it.
- Email and password are the only mandatory profile credentials for password registration. First name, surname and contact phone are optional and editable. Phone numbers cannot be used for sign-in, verification or recovery.
- A verified Google email can activate a customer account directly through OpenID Connect. No local password is required. Before linking Google to an existing email, verify ownership of that account. Keep one account and allow both linked sign-in methods.
- Passwords require at least eight characters, including a letter and a digit. Uppercase and special characters are optional. Store password hashes.
- Verification and password-reset links are single-use, valid for 15 minutes and invalidated by a replacement. Apply the password policy on reset. Unverified customers can sign in only to verify or request another link. Keep these accounts until explicitly removed; do not require re-registration.
- A password change or reset ends all panel sessions, including the current one. It does not revoke MCP tokens.

### Verification and abuse controls

Email is the only one-time password (OTP) channel. Customers can enable login OTP for password and Google sign-in. Every normal Super Admin sign-in requires local credentials and email OTP. Sensitive actions can require OTP even when a customer has disabled it for sign-in.

| Event                             | Required behavior                                                                                                                                     |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| OTP issued                        | Six digits, five minutes, single use. A new code invalidates its predecessor.                                                                         |
| Login OTP resent                  | Show a 60-second countdown. Allow three resends per login attempt without resetting failures.                                                         |
| Five incorrect OTP attempts       | End the challenge and require a fresh sign-in.                                                                                                        |
| Failed passwords                  | Check account and IP. After failures 5, 6, 7 and 8 or more, wait 1, 5, 15 and 30 minutes respectively. Successful sign-in resets the account counter. |
| Five consecutive failed passwords | Alert by email and Dashboard with time, IP and device, at most once per account per hour. Record every failure.                                       |
| New device                        | For either sign-in method, send email and Dashboard alerts with time, device, browser and IP. Let the owner end the session.                          |

### Sessions and tokens

Panel sessions are server-side in Redis. Use a `Secure`, `HttpOnly`, host-only cookie with `SameSite` and CSRF protection. A session lasts 24 hours, or 30 days with **Remember me**, unchecked by default. Both sign-in methods follow the same policy.

Customers can inspect devices, browsers and last activity and terminate sessions. The default is five active panel sessions and, independently, five active MCP tokens per account. At the session limit, let the authenticated owner choose an existing session to end before admitting a new one. At the token limit, reject creation or reactivation until a slot is available. Lowering either limit does not evict existing sessions or tokens. Block new issuance until the number of active sessions or tokens is below the corresponding new limit (00.089).

## 4. Sites, names and addresses

_Decisions: 00.024–051, 00.135._

Create the site, its single platform subdomain and an empty draft atomically, including under concurrent Dashboard and MCP requests. The default allowance is five sites per account. Count offline and never-published sites, but exclude sites in trash. When a limit drops below usage, show the overage (for example, `5/3`) and allow existing sites to be edited and published. Block creation until there is capacity.

Site and address-change limits follow the [global default, account override and audit rules](#9-storage-traffic-and-usage-limits).

| Field       | Rules                                                                                                                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Subdomain   | Normalize to lowercase. Require 3–32 ASCII letters, digits or single internal hyphens. No spaces, consecutive hyphens or leading/trailing hyphens.                                                                                          |
| Site name   | Optional; initially the subdomain. Trim outer spaces, allow Turkish characters, spaces and punctuation, maximum 100 characters. Unique per owner ignoring case, including trashed names. Resolve automatic collisions with `-2`, `-3`, etc. |
| Description | Optional, up to 500 characters. Available for Dashboard and MCP discovery; never injected into the site.                                                                                                                                    |

Check availability and reserved names on creation and rename. Administrators may add or remove extra reservations but cannot remove mandatory ones. Reserving an allocated name does not displace its owner; once released it cannot be reassigned while reserved. Offer five valid, available alternatives for an unavailable address. Never choose one automatically.

**Address changes** preserve the site name, content, versions, usage and publication state. An online site serves its current version at the new address; an offline site stays offline. No new version or site slot is needed. Stop serving the old address without redirecting and reserve it for the former owner for two hours. Invalidate old links and replace only active draft and preview links under the new address. Record the change.

Allow three changes per site per 24 hours across both channels by default. Failures and reversions to the reserved address within two hours do not count.

**Site trash** lasts seven days. Immediately stop live, draft and preview access, invalidate shared links permanently and reserve the name and subdomain. The owner may restore from the Dashboard if a slot becomes available before the original deadline. Restore content, draft, versions and address offline. Publication and new links require explicit action. Permanent deletion releases the address; early permanent deletion requires typing the subdomain in the Dashboard and is unavailable through MCP.

## 5. Draft, preview and live

_Decisions: 00.052–059, 00.065–071, 00.118, 00.132–136, 00.138–141, K12._

Every site has one active draft shared by its assistants. Draft edits consume no version slots and never modify the live site. Anyone with a valid draft or preview link can view that surface. The owner can revoke either link. A revoked link never becomes valid again.

| Customer action              | Result                                                                                                                                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Make the first clean change  | Issue a draft link automatically. There is no link for a new empty draft. Keep the link across subsequent clean edits.                                                                                                                     |
| Create a version             | Require root `index.html`. Freeze the content and versioned settings, issue a preview and replace the old draft and link atomically. The new draft starts from that version with a new ID; issue its link after the first successful edit. |
| Submit an unchanged snapshot | Reuse the retained version and any valid preview. Do not consume a slot or rotate the draft. Never revive an expired link.                                                                                                                 |
| Publish a draft directly     | One command first performs versioning, then publishes the resulting version. If versioning fails, keep the original draft. If publication fails, keep the version, its preview and the previous live site.                                 |
| Publish a retained version   | Switch the live site to that snapshot without touching the current draft. Successful publication expires that version's preview, not other previews.                                                                                       |
| Replace the live version     | Keep the former live version in history. Do not automatically create a preview for it. A fresh preview can be requested without using a new slot.                                                                                          |
| Roll back                    | Publish a retained version without making a new one. Keep the current draft by default or explicitly replace it from the rollback version.                                                                                                 |
| Take the site offline        | Stop public serving without deleting the site or version history.                                                                                                                                                                          |

A preview does not expire merely with time. Failed publication leaves it accessible. Revoking a preview does not delete the version. Draft and preview access remain subject to site, account and quota restrictions.

The Dashboard and MCP can start a new draft from any retained version or reset to the latest created version, live version, selected version or empty content. Replace the draft ID and revoke the old link without changing live content. Before overwriting unversioned edits, offer **save a version and continue**, **discard and continue** or **cancel**. Never discard changes silently.

Before **save a version and continue**, check the entire reset or rollback. If saving would evict the selected target or violate capacity, stop before changing anything. Explain how to free capacity, explicitly discard the edits or cancel. For rollback, also offer to publish the target while keeping the draft.

## 6. Version history and retention

_Decisions: 00.060–067, 00.090–091, K02._

- Use site-local numbers `V1`, `V2`, … and never recycle deleted numbers. Show version number, description, date and publication state. The assistant must supply a nonempty change summary of at most 500 characters for a new version. Republishing needs no new summary.
- A version's files and versioned settings are immutable. A validated description change through Dashboard or MCP is audited and does not create a new version.
- Retain **50 versions per site by default, minimum 2**. The live version counts and is protected; the draft does not count. At normal capacity, a successful new version moves the oldest non-live version to trash, even if it has a preview. A failed creation must not evict anything.
- If an administrator lowers the limit below usage, preserve existing versions. Require usage to fall below the new limit before creating another version, then resume normal rolling retention.
- Only the Dashboard permits confirmed manual deletion of a non-live version. Automatic and manual removals invalidate its preview and move it to trash for seven days without occupying an active slot.
- Restore a trashed version to its original number only if there is free capacity. Do not evict, publish or restore old links. The Dashboard supports confirmed early purge of one or multiple trashed versions. MCP cannot delete, purge or restore versions. Reclaim only files with no remaining references.

## 7. Editing and upload integrity

_Decisions: 00.072–082, 00.093, 00.161–172, 00.241–242, 00.260, K15–K16._

### One writer per site

An AI work session holds an exclusive draft editing lease, even when assistants share a token. Other sessions can read; different sites can be edited independently. Use revision checks and a lease identity to reject stale writes. Keep atomic operations short and release the lease when work ends.

The configurable inactivity timeout is 15 minutes. Reads and writes by the holder and active-work heartbeats renew the lease; an idle connection does not. The owner can confirm a forced release in the Dashboard. Record it and immediately block new writes from the old session. Draft rotation also invalidates the old lease.

If work is already processing, the owner may cancel it or let only that operation finish. On automatic expiry, an operation already processing may finish. Wait for completion, failure or timeout before granting the next lease. Account suspension or token revocation overrides permission to finish.

### An upload is atomic per batch

1. **Preflight.** Before accepting bytes, require a manifest with paths, sizes and SHA-256 hashes. Validate names, depths, types, counts, sizes, lease, revision and capacity. Report all detectable invalid paths, causes and remedies together. Reject the whole invalid batch without changing the draft or charging storage.
2. **Reserve.** Atomically reserve the positive net increase in unique bytes. Concurrent requests see existing reservations. Within five minutes of successful preflight, start transferring missing content or, if all files are already verified for this account, submit explicit commit. Otherwise expire the session and release the reservation.
3. **Transfer and verify.** Start the default 30-minute processing deadline at transfer start, or at explicit commit when no transfer is needed. Recompute uploaded hashes server-side. A valid upload protects its lease through that deadline even if disconnected. The owner can still force release.
4. **Resume.** Require the original active token and upload session ID. Recheck revision and lease. Retain verified complete files and report missing ones; restart partial files. Preserve the reservation and original deadline. An expired, inactive or revoked token cannot resume.
5. **Inspect.** Keep pending files private. Workers validate actual content and scan it with ClamAV before exposure. Keep signatures current through automatic updates in the independent ClamAV container. If scanning is unavailable, hold the operation within its deadline. Reject and clean infected files, notify the customer and Super Admin and record the event.
6. **Commit.** Require explicit commit even when no transfer was needed. Recheck authorization, references, lease and revision. Expose all changes together and reconcile the reservation against actual unique bytes. On failure, cancellation or timeout, remove temporary files, release reservations and preserve the last clean draft.

A ten-file batch becomes visible as ten changes or none. Larger projects use multiple atomic batches. A connection loss alone does not cancel a job. Revoking the token or suspending access cancels pending work, stops unfinished mutations, prevents late writes and releases temporary resources and locks. Preserve completed versions and publications and audit the intervention.

## 8. Supported content

_Decisions: 00.146–160._

| Category                       | Permitted extensions                                      |
| ------------------------------ | --------------------------------------------------------- |
| Pages, styles and browser code | `html`, `htm`, `css`, `js`, `mjs`                         |
| Data and manifests             | `json`, `xml`, `txt`, `csv`, `webmanifest`                |
| Images                         | `jpg`, `jpeg`, `png`, `gif`, `webp`, `avif`, `svg`, `ico` |
| Fonts                          | `woff`, `woff2`, `ttf`, `otf`, `eot`                      |
| Documents and archives         | `pdf`, `doc`, `docx`, `zip`                               |
| Media                          | `mp4`, `webm`, `mp3`, `wav`, `ogg`                        |

Display PDFs inline. Serve DOC, DOCX and ZIP as downloads only. Scan archives but never extract them for publication. Reject unsupported types, including native executables. Administrators may enable or disable supported types globally or per user, with the user setting taking precedence. New types require engineering validation. Disabling a type prevents new uploads and replacements, not deletion, existing content, publication or rollback.

Paths are case-sensitive. A wrong-case reference returns 404 and should be flagged by SEO analysis when detectable. Allow ASCII letters, digits, `-`, `_` and `.` within a segment. Reject spaces, Unicode filenames and hidden paths except `/.well-known/security.txt`. Only that hidden path is in V1 scope; HTTP serving alone is not HTTPS standards compliance. File contents can contain Unicode. Allow at most 20 directory levels excluding the filename, 255 bytes per segment and 1,024 UTF-8 bytes per relative path.

## 9. Storage, traffic and usage limits

_Decisions: 00.025–028, 00.080–108, 00.112–114, 00.142–143, 00.157, 00.232, 00.259, K01–K03, K16._

### Storage

| Resource        | Default              | Measurement                                                                  |
| --------------- | -------------------- | ---------------------------------------------------------------------------- |
| Account storage | 1 GB                 | Unique file bytes across all sites, drafts, versions and both kinds of trash |
| Site storage    | No separate cap      | A Super Admin may add a site cap. Enforce both caps when set.                |
| File size       | 25 MB                | Per file                                                                     |
| Upload batch    | 100 MB and 250 files | Both limits apply independently                                              |
| Site files      | 5,000                | Per draft or individual snapshot, never summed across history                |
| Redirect rules  | 25                   | Per draft or individual snapshot                                             |

Deduplicate content by SHA-256 within one account, never across accounts. Exclude metadata, logs, failed transfers, backups and generated export archives from storage charges. Show used, available and total storage. Retain shared bytes until their last reference disappears.

Compare unique bytes before and after the whole batch independently for the account and any capped site. At full quota, replacing a 10 MB file with 10 MB of new content is neutral only if the old file loses its last reference in that scope. A version or trash entry can keep it charged. Recheck both scopes at commit. Temporary staging space is not customer usage.

When storage is full or a reduced limit is exceeded, reject additional storage consumption. Allow neutral or reducing changes, deletion, versioning, rollback and publication that need no additional bytes. Preserve existing redirects when their limit drops; allow edits, deletion, publication and rollback but no additions until below the limit.

### Monthly traffic

The default is **10 GB per site per UTC month**. Live, preview and draft share the site counter. Renaming does not reset it. Reset on the first day of each month at 00:00 UTC.

| Account model                     | What stops serving when a limit is reached                                   |
| --------------------------------- | ---------------------------------------------------------------------------- |
| Independent site limits (default) | Only the exhausted site                                                      |
| Shared account pool               | All sites when the pool is exhausted                                         |
| Hybrid                            | A site when its own limit is exhausted; all sites when the pool is exhausted |

Count actual outgoing visitor content bytes after compression, including assets, downloads, bot traffic and partial responses. Browser cache hits without transfer cost zero. Exclude MCP transfers, management API and panel traffic. An in-progress download may finish across the cap; report actual overage. Enforce limits on new requests immediately, independently of analytics refreshes.

Block affected live, draft and preview requests with a standard temporary-unavailability page. Do not charge for it or reveal account or quota details. Preserve content and publication state. Customers can still use the Dashboard and MCP. Resume serving automatically only when **all** applicable blocks clear.

### Overrides and alerts

Super Admins can change global defaults and override individual account settings independently. Decision 00.086 covers panel sessions, active tokens, sites, subdomain changes, versions per site, lease duration, processing timeout, per-file bytes, per-batch bytes, files per batch and total storage. The other configurable settings include redirects, traffic, MCP limits and export frequency. Removing an override restores the current default. Audit changes. Ordinary changes apply to new operations without another login; in-flight operations keep their starting limits.

Traffic is the exception. Site-specific traffic overrides take precedence over user and global limits in independent and hybrid modes. Permanent changes to traffic limits or models take effect next UTC month. Show current and pending values. Administrators can grant immediate, audited site or account top-ups for the current month only. No unused allowance rolls over.

| Storage or traffic threshold | Email and Dashboard                   | MCP       |
| ---------------------------- | ------------------------------------- | --------- |
| 80% and 90%                  | Independently optional, on by default | Mandatory |
| 100%                         | Mandatory                             | Mandatory |

Report used, remaining and total quota, distinguishing site and pool limits. Send one storage email per threshold crossing and rearm after usage falls below it. Send automatic structured MCP notices for the assistant to relay at most once per token per threshold per day. Always explain blocked operations. Assistants can query usage, limits and alerts at any time.

## 10. Serving, analytics and search visibility

_Decisions: 00.104–145, 00.150–156, K13, K17._

### Request handling

Check access and quotas before resolving content. Unknown hosts, offline sites and never-published live addresses return the same standard HTTP 404. Suspended or deletion-pending sites show the neutral temporary-unavailability page used for quota blocks, without account details. For an accessible site, use this order:

1. Matching redirect, except for `/robots.txt` and `/sitemap.xml`, which bypass all redirects.
2. Exact physical file, then directory `index.html`. Do not infer `.html` extensions.
3. If a file or directory matches only by ignoring case, return the 404 response below, even in single-page application (SPA) mode. Otherwise SPA mode serves `index.html` for unknown page navigations only. Missing assets remain 404s.
4. Root `404.html` if present, otherwise the standard error page. Return status 404 on all three surfaces.

Allow same-site 301 and 302 redirects. Match exact paths before the most specific trailing `*` wildcard. Reject regex, chains and loops when saving, with an explanation shown in the Dashboard and MCP. Drop query strings by default; allow preservation per rule.

SPA mode defaults off. SPA settings, redirects (including query handling) and sitemap routes belong to the draft and snapshot. Settings-only changes can create a version without duplicating file storage. New drafts inherit these settings; preview, publication and rollback use the selected snapshot. Live indexing is a separate site-wide, audited setting, effective immediately and unaffected by rollback.

### Delivery and caching

Caddy serves static files, supports HTTP Range for media and large downloads, negotiates Zstd or Gzip where appropriate and avoids unnecessary recompression. Use `ETag` and `Last-Modified` for conditional requests and 304 responses. Caddy and the browser handle caching.

| Surface or live asset                                                              | Cache policy                         |
| ---------------------------------------------------------------------------------- | ------------------------------------ |
| All draft content                                                                  | `no-store`                           |
| All preview content                                                                | `no-cache`                           |
| Live assets whose URL hash matches the content                                     | 1 year, immutable                    |
| All other live content, including HTML, scripts, styles, media, robots and sitemap | `no-cache` (revalidate before reuse) |

Draft and preview policies override asset policies.

### Analytics

Show site and account totals in the Dashboard and MCP, with live, draft and preview breakdowns, date filters and last refresh time. Traffic reports filter by period and channel. Refresh reports every 15 minutes. Retain hourly data for 30 days and daily and monthly data for 12 months. A limit change must not rewrite historical consumption.

Count HTTP requests and successful server-served HTML page views, with source, period, site and account breakdowns in the Dashboard and MCP. Bots count toward requests and traffic; exclude identifiable bots from page views. Exclude downloads, assets and client-only SPA transitions from page views. Do not inject tracking scripts. Unique visitors, geography, device, browser and advanced analytics are deferred to V2.

### SEO and indexing

Drafts and previews always send `X-Robots-Tag: noindex, nofollow`. Live indexing is allowed by default. The Dashboard and MCP can read and change the live policy. It takes precedence over customer files.

Prefer a supplied `sitemap.xml`, then explicit AI-provided paths, then automatic HTML discovery. SPA routes must be actual paths, not dynamic templates. Use the current address and indexable live content for generated sitemaps. Prefer a supplied `robots.txt`; otherwise generate one referencing the sitemap. On rename, regenerate managed files and flag stale canonical, Open Graph, robots and sitemap references. Never silently rewrite customer HTML or snapshots.

Analyze each new version and allow on-demand analysis in the Dashboard and MCP. Validate sitemaps at version creation. Findings do not block publication. Preserve comparable per-version reports with per-page and overall scores, severity, explanation, remedy, affected path, line where available and score impact. Technical SEO scores are out of 100 per HTML page and overall.

| Technical SEO criterion              | Points |
| ------------------------------------ | -----: |
| Title and meta description           |     20 |
| Heading structure                    |     10 |
| Image alternatives                   |     10 |
| Canonical URL                        |     10 |
| Social metadata and Open Graph       |     10 |
| JSON-LD                              |     10 |
| Internal links and broken references |     10 |
| Viewport and mobile support          |      5 |
| Language and encoding                |      5 |
| Sitemap and robots                   |     10 |

Classify results as critical, high, medium, suggestion or pass. Mark unverifiable criteria, including undetectable SPA paths, as unevaluated without penalty. Scores measure technical checks, not search ranking. V1 uses static analysis; headless rendering, Lighthouse and Core Web Vitals are deferred. On request, the assistant can fix draft files, rerun checks and compare results. Publishing requires a separate request.

## 11. Customer Dashboard and MCP

_Decisions: 00.018–023, 00.103, 00.135, 00.170–173, 00.235–242, K10._

The responsive Dashboard supports light and dark themes. Keep the Dashboard simple and AI/MCP-first, with common tasks accessible to nontechnical customers and advanced tools revealed progressively. A skippable onboarding guide can be resumed or restarted. It begins with a short product introduction, then walks through the first site and address, token creation, connection verification, an example prompt and the draft-to-publication workflow.

| Area          | Customer controls                                                                            |
| ------------- | -------------------------------------------------------------------------------------------- |
| Overview      | Usage, recent activity, current jobs and issues requiring attention                          |
| Sites         | Addresses, metadata, working links, versions, publishing, rollback, redirects, SEO and trash |
| Analytics     | Site and account traffic, requests and page views                                            |
| MCP           | Token management, connection prompts and status                                              |
| Activity      | Private action history and outcomes                                                          |
| Notifications | Announcements, alerts, read state and channel preferences                                    |
| Settings      | Profile, language, sessions, security, exports and account deletion                          |

### Connect an assistant

V1 has no client-specific settings and no list of supported clients. Any assistant that supports MCP over Streamable HTTP with a bearer token can connect. The prompt gives one set of connection details and each assistant configures itself from them. The customer does not choose a client.

At issuance, give the customer a single copyable prompt containing the actual token, endpoint, authentication, setup request, connection test, tool discovery and examples. The assistant adds the connection to its own private user configuration, in the format its current documentation gives, and asks for permission where needed. It does not use OAuth. Do not require a separate manual setup flow, a one-time pairing code or a manual environment-variable step. Tell the customer the token can remain in the AI conversation history.

Show the secret only in the initial issuance response. Store only its hash. Never persist the raw token in logs, the database or idempotency records. A replay confirms issuance without revealing the secret; revoke and reissue a lost token.

The prompt links a public guide at `/mcp.md` on the MCP origin. The guide contains no credentials and explains editing, file upload, fixed preview, publication and rollback for any assistant.

Customers can name, rename, deactivate, reactivate and revoke tokens. Offer 7, 30 or 90 days, one year or no expiry; default to 90 days. Expired tokens cannot be used and occupy no active slot. A token covers **all current and future sites of its owner**, subject to account and site restrictions. It never grants access to another account.

### Authority and job behavior

An assistant can discover owned sites, create and rename them, edit drafts, manage supported site settings, analyze SEO, share links, publish, roll back, unpublish and move sites to trash. Publication requires no additional panel approval. Account, password and token management, permanent site deletion, version deletion, trashed-version restore and trash purges remain panel-only.

| MCP limit                 |    Default |
| ------------------------- | ---------: |
| Requests per account      | 600/minute |
| Requests per token        | 300/minute |
| Site creations            |    10/hour |
| Version creations         |    30/hour |
| Publications              |    30/hour |
| Concurrent uploads        |          5 |
| Concurrent MCP operations |         10 |

Apply user, token and operation limits together. Report remaining allowance and retry time; use HTTP 429 and `Retry-After` when limited.

Fast calls return directly. Long operations return a unique job ID with progress, status, cancellation where supported and structured errors. Show progress in the Dashboard in real time. Require an `idempotencyKey` for MCP mutations and generate keys automatically for Dashboard mutations. The same key and request return the existing result or progress; reject changed input with the same key. Retain keys for 24 hours after completion and never purge in-progress keys.

## 12. Language, notifications and email

_Decisions: 00.196–224, 00.256, K03–K04, K07._

### Language and templates

Ship Turkish and English across the landing page, sign-in, registration, customer and administrator interfaces, email, notifications, help, validation and system error pages. English is the default and fallback. At registration, use the first supported browser preference, allow an override, send the first verification message in that language and persist the selection. The profile preference takes precedence thereafter. Keep machine-readable API and MCP error codes stable in English and localize human explanations.

Maintain language and feature JSON files under `locales/` and localized email templates in the repository. Add languages, edit, version and revert these through Git and deployment. Templates support a subject, HTML, plain text, dynamic variables and required placeholder validation. Administrators can preview and send test messages. They cannot edit translations or templates in the panel. Dynamic announcements are stored separately in the database. Translations are never stored in the database.

### Notification center

Show an unread count, bell, toast and notification center with automatic SSE reconnection. Support marking one or all notifications read and deleting individual notifications. Automatically expire them after 90 days by default, configurable by Super Admin. This does not affect activity or audit retention.

| Notification type                                                             | Email default             | Dashboard default         |
| ----------------------------------------------------------------------------- | ------------------------- | ------------------------- |
| Verification, OTP, password changes, suspicious sign-ins and account deletion | Required where applicable | Required where applicable |
| Exhausted storage or traffic, archive ready                                   | Required                  | Required                  |
| Approaching quota, maintenance                                                | On                        | On                        |
| Publication, general announcements, usage summaries                           | Off                       | On                        |

Lock required preferences. Let customers change optional channels independently by type. Authentication codes are delivered by email only.

### SMTP and failed delivery

Use standard SMTP. Bundle Postfix as an independent container on the internal Docker network at `smtp:25` with a persistent outbound queue and no published SMTP port. Super Admins may switch to external SMTP. Use only the active configuration; no automatic fallback.

Encrypt all SMTP settings in PostgreSQL: host, port, username, password, TLS/SSL, sender name and address, Reply-To and connection timeout. Test changes by sending to the verified administrator address. Keep the previous configuration active until success, mask sensitive errors and audit changes. Initial setup is described in section 14.

Retry transient failures up to five times by default, waiting 1, 5, 15, 30 and 60 minutes between attempts. Administrators can configure the policy. Never retry permanent failures or expired time-sensitive messages. Super Admins may resend still-relevant failed messages individually or in bulk, excluding security and time-sensitive verification mail, and each resend is audited.

Record recipient, type, template, language, timestamps, status, retry count, next attempt, masked error, SMTP response code and message ID. Distinguish pending, processing, sent, failed and retrying. Exclude message bodies, codes, verification links and secrets. Default retention is six months, configurable by Super Admins. Clean daily without deleting pending or retrying work.

### Announcements

Super Admins can draft, preview, schedule and send informational, maintenance, warning or critical announcements by Dashboard and email. Respect preferences and start/end times. Require English title and body, allow translated versions and previews, and use the profile language with English fallback.

- Target an individual, group or everyone. Combine account/email, account status, registration range, last sign-in, language, site count, storage/traffic utilization, active sites and MCP usage. Preview recipients and counts.
- Dynamic targeting evaluates filters at send time by default. Static targeting freezes the initial selection. Both recheck account status and preferences, exclude deleted accounts and retain actual recipient history.
- Choose notification (default), banner, modal, toast or a combination. Configure banner and modal dismissal. Remove expired announcements. Preserve read and dismissed states unless an administrator explicitly resurfaces an announcement or marks it unread.
- Keep version history and support rollback. Update Dashboard content without automatically resending email. Explicit resend and resurfacing are independent. Preserve earlier metrics and audit administrative changes.
- Report target counts, delivery successes and failures, Dashboard views, reads, dismissals, read rate, language/version breakdown and per-user view/read times. Export CSV. No email tracking pixels.

## 13. Account lifecycle, privacy and export

_Decisions: 00.174–176, 00.185–195, 00.229–231, K06, K18._

| State or action                  | Access and consequences                                                                                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner requests deletion          | Dashboard only. Reauthenticate and verify email OTP. No administrator approval. Start a seven-day countdown and audit the request.                                                                                  |
| Owner deletion pending           | Disable all live, draft and preview access and deactivate MCP tokens. Reserve subdomains and preserve data. Show a read-only Dashboard with remaining time, deletion date, export and cancellation.                 |
| Owner cancels in time            | Require email OTP. Restore account access and preserve addresses, content and versions. Sites stay offline, tokens stay inactive and old links remain invalid. Explicitly republish and reactivate eligible tokens. |
| Site suspended                   | Block its live, draft, preview and MCP access. Other sites remain usable. Preserve data.                                                                                                                            |
| Account suspended                | Block all sites and MCP. Keep read-only Dashboard access. Preserve data.                                                                                                                                            |
| Administrator initiates deletion | Suspend the site or account during the default seven-day wait. Only a Super Admin can cancel this process.                                                                                                          |
| Permanent account deletion       | Remove the account and associated content. Cancel running exports and delete prepared archives. Independent audit retention still applies.                                                                          |

### Export

Owners may request an export from the Dashboard at any time, including during pending deletion. Require email OTP even when login OTP is off; do not require another password entry. The default is one request per 24 hours, configurable by Super Admin. Exports remain available during suspension and administrator-initiated deletion unless an administrator records a reason to restrict them. A site restriction excludes only that site. Audit restrictions.

The Worker prepares ZIP content for sites, drafts and retained versions, plus JSON for account and domain information, usage and activity. Exclude passwords, tokens and secrets. Notify by email and Dashboard when ready. The email instructs the owner to use the Dashboard and contains no direct download link.

Only the signed-in owner can download, without another OTP. Show the actual deadline: **24 hours after preparation or permanent deletion, whichever comes first**. Never extend deletion for an export. Remove expired archives automatically and exclude them from customer storage.

If a site becomes restricted after preparation, immediately block the old archive and automatically rebuild it with only the permitted data, including filtered JSON. Do not charge another request or extend the original download deadline. An account-wide export restriction blocks the entire download.

### History and retention

| Record                         | Visibility and content                                                       | Retention |
| ------------------------------ | ---------------------------------------------------------------------------- | --------- |
| Customer activity              | Owner's Dashboard and MCP: time, type, source, site, outcome and explanation | 1 year    |
| Successful and failed sign-ins | Owner's Dashboard only: time, IP, device, browser, method and outcome        | 90 days   |
| Administrative audit           | Actual actor, time, action, before/after values and result; exclude secrets  | 2 years   |

Expire records automatically. Administrative audit records cannot be edited or deleted manually through the panel or MCP.

## 14. Super Admin and operations

_Decisions: 00.211–216, 00.225–234, 00.246, K04–K05._

### Setup and recovery

1. At first installation, issue a single-use, 30-minute bootstrap token from the CLI. It grants access only to the setup wizard.
2. Create the first local Super Admin. Configure local SMTP by default or choose external SMTP. Send a test and verify the administrator's address by email OTP before opening normal Dashboard access or customer registration.
3. Issue ten single-use recovery codes to each Super Admin. Show them once and store hashes. Disable bootstrap after setup.

Super Admins have independent accounts and equal permissions. They may create other administrators but cannot disable or delete the last active one. Google sign-in is for customers only. When email is unavailable, an administrator can use a password and recovery code. The CLI can repair SMTP settings or explicitly restore local SMTP. Audit all recovery actions.

### Support, enforcement and emergency access

- **Read-only support:** without customer approval, require a reason and fresh administrator OTP. Show a persistent impersonation warning. Permit inspection of sites, drafts, files and versions, never edits, deletion, publication, passwords, tokens or secrets. Never show draft or preview link URLs. Return to the administrator panel after 30 minutes by default, configurable. Notify the customer by email and Dashboard. Audit the real actor, start, end and actions.
- **Suspension:** require a reason. Suspend a site or account indefinitely or until automatic expiry. Notify the customer by email and Dashboard. Lifting a suspension cannot override another active restriction.
- **Administrator deletion:** require reason, local password and email OTP. Notify the customer and apply the separate lifecycle in section 13.
- **Emergency intervention:** end customer sessions and permanently revoke MCP tokens independently for one customer or platform-wide. Require password renewal when needed. Require administrator password, OTP and a reason. Notify affected users.
- **Maintenance:** independently schedule or immediately restrict the landing page, registration, Dashboard, MCP, uploads, publishing, draft/preview or live serving. Keep administration accessible. Leave live sites unaffected by default. Show a description and expected end time; affected services return HTTP 503 with `Retry-After`.

Audit all administrative actions. The integrated health view covers CPU, memory, disk, containers, PostgreSQL, Redis, jobs and queues, API/MCP latency, failures, SMTP, certificate expiry and the last successful backup. No separate monitoring stack is selected. Send critical alerts automatically.

<a id="15-previous-mvp-and-rollout"></a>

## 15. Deployment, backup and recovery

_Decisions: 00.243–251, 00.258–260, K06–K11, K14._

There are two environments: a local development laptop and one production VPS. Isolate configuration, secrets, PostgreSQL, Redis and file volumes. Development must not email real customers. Production uses Docker Compose with independent Caddy, web, API, MCP, Worker, PostgreSQL, Redis, Postfix and ClamAV containers. Use persistent mounts, health checks and automatic restarts. Keep production services separable by design for future separation; V1 remains one production VPS, not a multi-host deployment.

GitHub Actions runs tests, lint, builds and security checks. These checks are introduced in phases, as described in the [quality profile](quality-profile.md#phased-ci-k19), and never run on the production VPS. Do not publish images: build them on the server from the approved Git commit and tag them with it. Require manual production approval and controlled migrations. Normal upgrades require a successful pre-deployment backup and a compatible rollback target. Minimize interruption to published sites. On failed health checks, roll back automatically to a compatible previous release.

On first installation, verify the target is empty before omitting the pre-deployment backup. Keep service closed on failure. After setup, take and verify an initial full backup before opening registration.

### Backup policy

Use a configurable filesystem destination on an independently mounted NFS share. Verify the mount before writing. If unavailable, alert the administrator immediately and never silently write to local disk. Restrict NFS access to authorized systems.

| Setting                        | Default                                                                     |
| ------------------------------ | --------------------------------------------------------------------------- |
| Full backup                    | Sunday at 03:00                                                             |
| Incremental backup             | Monday through Saturday at 03:00                                            |
| Retention                      | 7 daily, 4 weekly and 6 monthly restore points                              |
| Additional backups             | Mandatory before upgrades and after initial setup; manual backups available |
| Recovery point objective (RPO) | At most 24 hours of lost data                                               |
| Recovery time objective (RTO)  | Restore service within 8 hours                                              |

Allow Super Admin configuration of scheduling and retention. Compress and deduplicate backups, reuse unchanged data and prune without breaking restore chains. Verify checksums, file integrity and incremental chains after every backup. Alert immediately on failure. Measure actual recovery time on a clean VPS during initial production setup. The objectives are targets; checksum success alone does not demonstrate recovery. No scheduled restore drills are required.

**Backup contents:** PostgreSQL including critical job records, customer files, drafts, retained versions, publication and link state, system configuration, TLS certificate material and keys, and audit history. Exclude temporary files, images built for deployment, application source and **all Redis data**, including BullMQ queues, sessions and caches.

**Secrets:** apply no additional encryption to full or incremental backup files. Fields already encrypted in PostgreSQL remain encrypted. Use Docker Compose Secrets to provide application encryption keys read-only to the services that need them. Keep them outside Git and backup sets. Maintain secure, independent recovery copies, separate environment keys and controlled rotation. Retain keys needed to read older encrypted fields.

### Restore contract

1. Support full recovery via CLI and account, site or version recovery via Super Admin. Select a restore date and reconstruct the incremental chain automatically.
2. Verify integrity, preview the scope and impact, and require password and OTP for critical administrative actions. Back up existing data before replacement: take an incremental backup where a chain exists, otherwise a full backup. Only a verified empty target may skip this step. Show progress, audit the action and support rollback on failure. A scoped restore replaces the selected scope. A restored result above a limit is allowed and shown as overage.
3. Keep permanent deletion records for account, site and version IDs without customer content or personal details. Maintain an independently protected copy outside the production database. Before opening access, apply current records and remove permanently deleted data from the restored state. Keep each record until the last backup that might contain the deleted data expires. Let old backups age out normally.
4. Maintain independent, current records of security changes. Before reopening access, apply later token and link revocations, account and site restrictions, password changes and recovery-code consumption. Never restore an obsolete credential. Deny affected access until its current state can be verified. If the independent record store is unavailable, revocations, suspensions, password changes and deletions take effect immediately and are shown as pending protection. A full restore invalidates all restored draft and preview links. A scoped restore invalidates the draft and preview links in its scope.
5. On full recovery, rebuild caches and require fresh sign-ins. Reconstruct only safe, repeatable jobs from PostgreSQL. Never automatically repeat an operation with an uncertain outcome or replay old OTPs or emails. Normal Redis persistence across restarts does not make Redis a recovery source.

## 16. Engineering and release requirements

_Decisions: 00.252–261, K19–K20._

| Area       | V1 requirement                                                                                                                                                                                                                                                                                        |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Structure  | Strict TypeScript, a modular monolith in one Git monorepo with pnpm workspaces and one lockfile. Nx and Turborepo are not required. Independently buildable and deployable web, API, MCP and Worker applications.                                                                                     |
| Backend    | NestJS modules and dependency injection. Domain, Application, Infrastructure and Presentation boundaries. API, MCP and Worker share use cases. Keep the domain independent of the framework and ORM.                                                                                                  |
| Data       | PostgreSQL through TypeORM only, including migrations. No hand-written native or raw SQL. Disable production schema synchronization. Keep persistence and mapping in Infrastructure.                                                                                                                  |
| Web        | Next.js App Router. Static generation for the landing page; interactive customer and administrator panels. NestJS owns authorization and business rules. No direct web access to the database or duplicate backend.                                                                                   |
| UI         | Tailwind CSS, shadcn/ui, Lucide, TanStack Query and Table, React Hook Form, Zod, next-intl and Recharts. Add Zustand only where needed.                                                                                                                                                               |
| Interfaces | NestJS REST controllers, validated DTOs, consistent errors, Swagger/OpenAPI and a generated TypeScript client. Share relevant contracts with the frontend.                                                                                                                                            |
| Jobs       | BullMQ with persistent Redis and `@nestjs/bullmq`. Separate email, notification, file-processing, publishing, backup, cleanup, export and analytics queues. Support retries, backoff, priorities, concurrency limits, failure handling, schedules and idempotency. Track critical jobs in PostgreSQL. |
| Files      | Local filesystem on a persistent Docker bind mount, PostgreSQL metadata, atomic writes and publication, a central storage service with future portability, Worker cleanup of unreferenced files. NFS is the backup destination.                                                                       |

Apply Clean Code, Clean Architecture, SOLID, KISS, DRY and YAGNI in review, with separation of concerns. Prefer clear responsibilities and simple dependencies. Use design patterns to solve demonstrated problems; avoid speculative abstractions, unnecessary wrappers and dependencies, and uncontrolled `any`.

Require unit, integration and end-to-end tests using Jest/Vitest, Testing Library, Testcontainers, Supertest and Playwright as appropriate. Cover at least **80% of changed executable production lines** and test critical behavior regardless of that number. Do not add tests solely to raise coverage.

Required checks include strict type checking, ESLint, Prettier, architecture boundaries, raw SQL prevention, dependency vulnerabilities and secret scanning. Failed required checks block merge and deployment.

Follow the [phased CI requirements](quality-profile.md#phased-ci-k19) from the first PR (K19). The [recovery acceptance gate](plan.md#phase-12--platform-operations-and-infrastructure) requires both administrator controls and operational infrastructure (K20).

## 17. V1 acceptance scenarios

Use these customer outcomes to evaluate a release alongside the detailed rules above:

- **First publication:** a new customer can connect an assistant using the generated prompt, find a site by name and publish static content without hosting knowledge.
- **Review without surprises:** while a client reviews V5, new draft edits do not change V5. Publishing V5 shows exactly the reviewed snapshot and preserves newer work.
- **Safe failure:** a rejected batch, stale editor, interrupted scan or failed publication leaves the last clean draft and prior publication intact as applicable. Repeating a request cannot duplicate its effects.
- **Enforced limits:** concurrent uploads cannot spend the same free bytes. Exhausting one independent site quota does not interrupt another site. The customer can see why access stopped and when it can resume.
- **Account control:** customers can end sessions, revoke an assistant, export data and cancel a pending owner deletion. Administrative support access remains read-only and attributable.
- **Recovery:** a clean VPS can serve the selected recovery point without resurrecting permanently deleted content, restoring old sessions or repeating uncertain jobs. Record the measured recovery time and data loss against the objectives.
