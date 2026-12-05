# ADR 0010: Site version retention

**Status:** Accepted

## Context

[ADR 0002](0002-site-versions-and-hostname-state.md) gives a site a shared version history and gives each hostname independent availability. [ADR 0009](0009-approved-rollback-and-publication-outcomes.md) requires rollback approval to bind a retained target and preserves the result of an identical application retry. The product sets a retention target of 50 versions and allows active owners to remove versions.

## Options considered

- Cap the site at 50 versions total, reserving places for protected versions, or keep the newest 50 retained versions plus any older protected versions.
- Remove version rows and associated content, or record removal while preserving historical references and sealed content.

## Decision

Rank each site's retained versions by creation time descending, then numeric version ID descending. Count protected versions that fall within the latest 50 in that set. Keep older versions in addition to those 50 when either condition applies.

- The version is the site's selected version. Its protection continues when all hostnames are offline.
- The version is the bound target of a pending or approved rollback for that site and account, the approval has not expired, and the application has no recorded definitive failure.

Allow a verified, active owner to remove any retained version outside these protections. Rollback can select a version older than other retained versions, and those unprotected versions remain eligible for manual removal. Dashboard access continues to follow [ADR 0006](0006-shared-access-rules-and-activity.md). Verified inactive owners can list versions in the dashboard. Both MCP operations require a valid credential and an active verified owner. Version controls introduce no publication or rollback authority.

Use the same transaction and lock order for retention and publication changes. Lock the owning account, then the session or credential, then the owned site before checking or modifying approval and version state. Check expiry against a single database timestamp for each retention evaluation after acquiring the locks. Publish or roll back and prune within the successful switch transaction. A new manual removal also prunes in its transaction. Expiry, denial and definitive application failure release their approval protection for the next successful retention operation. Taking a hostname offline leaves retention state unchanged.

Record removal and its history together. Immutable removal metadata on the version can serve as the history record. It identifies the version, the transition from retained to removed, its timestamp, actor, source, and whether removal was manual or automatic. A removal is permanent in the retained inventory and the version cannot be used in a new rollback request. An authorized deletion retry for the same site and version succeeds with the existing removal and creates no further change. Keep version rows, publication and approval references, and sealed artifacts under [ADR 0003](0003-durable-uploads-and-reviewed-artifacts.md). Identical retries of a completed application can still retrieve their stored outcome. The MCP list identifies the originating upload operation for each retained version so it can be passed to the existing rollback flow.

## Contract examples

- Publishing V51 with no older protected version leaves V2 through V51 retained. If V1 is the target of an unresolved, unexpired rollback, the same publication retains V1 alongside V2 through V51. Applying the rollback selects V1 and keeps it protected after the approval is consumed.
- An active owner can delete an unprotected, unselected V25 and see one removal in site history. Deleting V1 while it is selected is rejected, including when the site's last online hostname has been taken offline. If a later switch releases the selection, the next retention evaluation can remove V1 once its approval protections have also ended and it falls outside the latest 50 retained versions.

## Consequences

A site can retain more than 50 versions while older versions are protected. Once a rollback request ceases to protect a version, that version can remain in the inventory until a successful retention operation. The additive migration leaves existing versions retained. An existing site applies the same policy on its first successful retention operation. Physical storage and historical references remain in place for separate disk accounting and reclamation decisions. Legacy Web and MCP application code does not recognize removed versions. A rollout must avoid overlapping legacy publication writers with retention-enabled writers.
