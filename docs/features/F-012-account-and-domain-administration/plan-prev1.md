# F-012 · Account and domain administration

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 3 register](../../TASKS-prev1.md#phase-3) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** Super Admin and active domain owner. **Delivery owner:** Developer. **Prerequisites:** F-003, F-009, F-010, F-011.

## Outcome

Show account status, domain counts by type, retained version count and disk usage. Support administrator account and domain activation controls and customer domain deactivation or removal through both channels. Record the actor.

## Acceptance

These local criteria contribute to K6, K8 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Define disk accounting and hostname reuse with the PO and aggregate per-account usage. |
| K2 | Deliver privileged account and domain activation controls with attributed history. |
| K3 | Deliver domain deactivation and removal for owners through dashboard and MCP. |
| K4 | Verify domain-type counts, retained versions, disk usage, access boundaries and deletion history. |

## Acceptance scenario

An authorized Super Admin can change one account or domain and identify the actor in history. A regular user cannot access privileged controls or change a foreign domain. An active owner can deactivate or remove their domain through dashboard or MCP. Deactivation or removal takes only that publication offline and retains its history, TLS eligibility is denied, and the sibling publication and selected version are preserved. Reactivation makes a nonremoved domain available but leaves its publication Offline. An explicitly approved future restoration workflow is outside F-012; removal remains terminal and the hostname reserved.

## Architecture and sequencing

The Architect recommended and Product Owner accepted recorded content bytes as the sum of ready upload file sizes once per file record and sealed artifact manifest file sizes once per artifact, attributed to the owning account. Include retained content associated with removed resources and preview-only artifacts; exclude pending declared bytes, temporary/orphan/staging copies, metadata, DB, TLS, backups and filesystem overhead. Aggregate counts independently: allocated Active and Inactive domains counted by type, Removed excluded from allocation quota/counts, retained versions counted once per site version. Custom counts remain zero until provisioning is delivered. Hostname uniqueness remains reserved for terminal removed records.

Provision the Super Admin role through an explicit operator-only grant to an existing verified account. Registration defaults to customer. Require a current verified Active administrator dashboard session and same-origin mutation, rechecking actor and target under deterministic account locks. Account deactivation changes account status independently of existing publication state. Domain inactive/removed status and an existing Online publication transition to Offline commit together with attributed history. Repeated same-state changes add no duplicate transition. Active owners use the same owned domain service through dashboard/MCP; the administrator identity is recorded without exposing unrelated account data.

[ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md) · [ADR-0013](../../architecture/adr/0013-account-domain-administration.md) · [Issue #42](https://github.com/yildizib/codomain/issues/42)
