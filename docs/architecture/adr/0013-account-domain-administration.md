# ADR 0013: Account and domain administration

**Status:** Accepted

## Context

[ADR 0002](0002-site-versions-and-hostname-state.md) separates account, hostname and publication state. [ADR 0006](0006-shared-access-rules-and-activity.md) requires privileged actions to identify the responsible administrator. [ADR 0009](0009-approved-rollback-and-publication-outcomes.md) protects the exact approved hostname set, and [ADR 0012](0012-account-private-activity-history.md) retains ownership-scoped historical records. F-012 adds privileged account and domain controls, owner domain management, and per-account usage reporting. The current domain schema supports platform hostnames only. The Web process does not mount quarantine storage.

## Options considered

- Use the existing dashboard identity plus a persisted role, or introduce a separate administration authentication service. The former preserves the verified session and recovery contract, with fewer operational dependencies.
- Physically delete or make removed hostname records reusable, or retain terminal tombstones. Tombstones preserve ownership and history and avoid transferring a previously served hostname without an agreed reassignment and cleanup policy.
- Traverse filesystem volumes for physical disk occupancy, or aggregate committed customer-content metadata. Metadata reporting avoids extending Web filesystem access and prevents a shared site's content being counted repeatedly for each hostname or version. It does not establish actual filesystem occupancy.

## Decision

### Privilege and attribution

Persist a Super Admin role on the account, defaulting existing and newly registered accounts to the customer role. Grant or revoke the role through the trusted operator's database administration channel using an explicit account identifier; a grant requires an existing verified account. Registration, email address matching, customer-facing endpoints and MCP cannot grant or revoke a role. Document the operator procedure; no production grant occurs as part of migration. There is no separate administration authentication mechanism.

The administration dashboard requires a current verified Active dashboard session and the persisted Super Admin role. Administrative mutations also require the dashboard's existing same-origin request policy. Recheck authorization in the transaction and serialize against both actor and affected account state; when two account locks are needed use deterministic identifier order. Derive the actor from the authenticated account, never from a submitted actor value. Keep administrator account identifiers in the existing text actor fields and a distinct `super_admin` source for administrative transitions; preserve historical actor values unchanged.

An administrative account activation or deactivation changes the target account status alone, appending its transition in the same transaction. Account deactivation preserves existing live publications and verified dashboard read/offline access, but blocks new protected MCP and active-account management operations. Account activation does not restore or change any publication.

### Domain lifecycle

Active verified owners may deactivate or remove their own domain records through dashboard and MCP. A shared transactional domain operation enforces ownership, current authorization and state rules for both channels, and shares transition logic with the administrator path. Administrators may activate or deactivate individual domains. Removal is terminal: no actor may reactivate a Removed record. A repeated request for its current state has no second state transition.

Domain deactivation or removal closes only that hostname. In the same transaction, set its domain state to Inactive or Removed and set an existing Online publication to Offline, appending the respective history records. Preserve the selected site version, all other hostname and publication states, content, and prior history. Serialize against publication and allocation using the target account lock followed by the site and affected hostname/publication locks. Domain activation changes only the domain state: it can restore certificate eligibility, but cannot bring an Offline publication online or bypass the exact hostname approval requirement. The existing approval flow deliberately preserves explicitly Offline hostnames; adding an explicit approved restoration flow is not part of F-012.

An Inactive or Removed platform hostname is not eligible for new certificate issuance or live serving. Keep Removed records, their ownership, uniqueness and history; exclude them from allocation counts and ordinary management inventory, but retain their historical visibility. Active and Inactive platform allocations count toward the allowance. A removed platform allocation frees a quota slot but its hostname remains reserved and unavailable to all accounts throughout the MVP. There is no physical deletion of files or rows, or hostname reuse timer. Reassignment and physical content reclamation require separately accepted decisions.

### Usage reporting

Report per-account domain counts (platform subdomains, custom domains and custom subdomains) for allocated Active or Inactive records, and retained versions for site-version rows without removal metadata. Count each domain and version once independently; do not multiply totals by joining multiple one-to-many relationships. Custom counts are zero until the relevant provisioning support is delivered. Do not infer custom classification from hostname text.

The disk-usage metric is **recorded content bytes**, not physical filesystem occupancy:

- Sum the recorded size of each successfully received (ready) upload file once, including ready files in an incomplete upload.
- Sum file sizes in each committed sealed-artifact manifest once, independently of the number of previews, versions or hostnames referencing the artifact.
- Attribute content through the owning upload/site/account relationship. Include retained content associated with removed domains or versions and preview-only artifacts. The quarantine and sealed copies both count because they represent separate stored copies.

Exclude pending declared but not ready files, temporary files, orphaned and uncommitted staging content, database and history storage, manifest metadata, TLS data, backups and filesystem allocation overhead. Compute with exact integer/numeric aggregation and represent byte totals and identifiers as decimal strings at JSON boundaries. Clearly label the usage figure and its accounting basis. Do not treat these numbers as proof of exact physical disk occupancy or use them for quota enforcement. The metric requires no new filesystem access from Web.

The same ownership-scoped history projection continues to expose removed-resource transitions to verified owners; recognize the new Removed outcome and Super Admin source without exposing another account's private data or credentials. Administrative history records the actor, previous state, next state, source and time.

## Contract examples

- Deactivating an account with live A and B leaves A and B live; its verified customer can still view the dashboard and take one publication offline, but cannot perform protected MCP operations. Deactivating only domain B closes B and leaves A and the site's selected version unchanged. Reactivating B leaves B's Offline publication untouched.
- An approved switch including A and B cannot apply unchanged after B is deactivated or removed: its eligible hostname set has changed. A new switch must follow the existing reviewed approval contract.
- If a customer has allocated two active and one inactive platform hostname, the allocation count is three. Removing one reduces that count to two, but the removed hostname remains unavailable even to the former owner. Its history remains visible.
- One ready upload file of 100 bytes and one sealed copy of that file contribute 200 recorded content bytes, even if two hostnames and several versions reference the same sealed artifact. An additional declared but unreceived file contributes zero. Removing a version reduces the retained-version count, not those recorded content bytes.
- A customer or inactive Super Admin session is not authorized for the administration panel. An active owner may not change another account's domain through either customer channel; the denied operation performs no state transition and must not expose the foreign resource.

## Consequences

This additive schema and shared service preserve the existing customer session, publication approval, and content storage boundaries. Accounts and domains gain administrative controls without creating a separate authentication service. Logical removals consume storage and reserve names until a future reclamation/reassignment decision. Disk totals are attributable and reproducible from PostgreSQL, but intentionally exclude physical overhead and transient/untracked bytes. [ADR 0014](0014-live-quota-configuration.md) defines the live allowance configuration and non-destructive reduction behavior; F-014 through F-016 retain responsibility for custom-domain provisioning and certificate decisions.

[ADR 0015](0015-existing-custom-domain-proof-and-pending-attachment.md) extends custom-domain allocation with proof-first account-private requests and a verified Pending state; allocated Pending custom domains enter the relevant counts but cannot be activated during F-014. Unverified claims do not reserve hostnames; allocated Removed tombstones remain reserved.
