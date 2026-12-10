# ADR 0009: Approved rollback and publication outcomes

**Status:** Accepted

## Context

[ADR 0002](0002-site-versions-and-hostname-state.md) defines a shared live version and independent hostname availability. [ADR 0007](0007-mcp-upload-and-dashboard-approval.md) defines approval for publishing sealed content. Rollback needs to identify the exact retained version, and site history needs to show a definitive application failure after the attempted switch has been undone.

## Options considered

- Reuse the existing MCP and dashboard approval flow for rollback, or add a separate dashboard flow that applies rollback directly.
- Record application outcomes in PostgreSQL, or report failed applications only to the initiating MCP client.

## Decision

Reuse the existing dashboard approval flow for publication and rollback. An MCP rollback request binds the verified owner, site, rollback action, retained target version, its sealed artifact and digest, the exact eligible online hostnames, and expiry. The dashboard displays the binding and records the owner's explicit decision. Applying the approval through MCP revalidates active access, ownership, expiry, and the bound inputs. A different live version selected by an intervening switch is compatible with the approval when its bound inputs still match.

Serialize publication, rollback, and taking a hostname offline against the same site and account state. Publishing a new artifact creates an immutable version. Rollback selects the existing retained version. A successful switch commits the shared version pointer, approval result, and transition history together. Explicitly offline hostnames stay offline. A verified owner can take one publication offline through the dashboard while their account is active or inactive. Commit that publication change with its history and preserve the domain record, certificate eligibility, retained versions, and other publications. Repeating the offline action has no additional effect.

Persist a definitive application failure only for an authorized apply that matches an approved request and reaches application checks or execution. Record a safe reason and time against the approval, account, and site. Keep the failure available after any switch writes roll back and preserve the prior version, hostname states, and successful transition history. An identical retry can retrieve the stored success or definitive failure without another effect. Transient infrastructure failures preserve the prior state and leave the operation eligible for retry. Account-owned site history reads the application outcome from PostgreSQL and excludes credentials and preview secrets.

## Contract examples

- A customer approves rollback to version V1 with A and B online. Another approved switch changes the live version while the target V1 and the set A and B remain valid. Applying the rollback selects the retained V1 for both addresses and records the transitions together.
- A customer approves rollback to V1 for A and B, then takes B offline before applying it. The affected hostname set has changed. The application records a definitive failure and requires fresh approval. A continues to serve its prior version, B stays offline, and the owner can see the failed application in site history.

## Consequences

Web and MCP share the publication transition rules and outcome records. F-008 verifies those transitions and failure handling independently. F-007 uses the same failure record to verify that the dashboard reports the failed switch and still links to the prior live publication. This decision extends the approval contract in [ADR 0007](0007-mcp-upload-and-dashboard-approval.md) and follows the access and activity rules in [ADR 0006](0006-shared-access-rules-and-activity.md).

[ADR 0015](0015-existing-custom-domain-proof-and-pending-attachment.md) excludes Pending custom attachments from the eligible target set and leaves custom activation to fresh approval in F-016.

[ADR 0017](0017-custom-certificates-and-linked-publication.md) adds certificate-ready Pending hosts to fresh Publish bindings and preserves the existing online-only rollback and offline rules.
