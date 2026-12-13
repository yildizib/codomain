# ADR 0006: Shared access rules and activity

**Status:** Accepted

## Context

Customers operate from the dashboard and through their own MCP client. Account activation controls access, while publication state controls whether each address serves content.

## Options considered

- Apply access and activity rules independently in each process or share the product rules across entry points, with channel-specific capabilities.

## Decision

Require email verification for sign-in and explicit acceptance of versioned policies at registration. Apply the [product capability matrix](../../product-prev1.md#accounts-and-access). Each protected MCP request checks active account status, token validity and resource ownership. Reveal raw tokens only at issuance. An inactive customer retains dashboard read access and can take one publication offline through the dashboard. Existing publications otherwise keep their state.

Commit every state transition and its history entry together. Track authenticated MCP connections and dashboard and MCP activity with time, resource, source and outcome. Keep activity account-private and omit raw tokens, passwords and preview secrets. Record the administrator on privileged changes.

## Consequences

The first account, token, hostname and publication tasks need the shared policies and event contract before the customer activity and administration screens are delivered. [ADR 0012](0012-account-private-activity-history.md) defines the customer activity projection and retains history without automatic expiration for its first release. [ADR 0013](0013-account-domain-administration.md) defines operator-assigned administration, attributed transitions and recorded content bytes. Time-based expiration remains open.

[ADR 0015](0015-existing-custom-domain-proof-and-pending-attachment.md) extends shared access and activity to existing custom-domain onboarding and its operator-assigned entitlement.
