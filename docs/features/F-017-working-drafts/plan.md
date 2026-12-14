# F-017 Working drafts

Status: Architecture approved in ADR 0019. Implementation is in progress under issue #77.

An active customer can give their AI a site to edit and can share a stable working URL. Each clean batch becomes visible at that URL without consuming a retained version. A batch is a set of additions, replacements, and deletions submitted together.

## Acceptance criteria

| ID | Required behavior | Evidence and stage |
| --- | --- | --- |
| K1 | MCP starts an owned draft from the latest deployed preview, from the live version when there is no deployed preview, or from an explicitly selected retained version. A site without any of these starts empty. | Independent Tester on the integrated candidate using PostgreSQL and the normal MCP entry point. |
| K2 | A complete batch becomes visible atomically after Worker validation and ClamAV scanning. Pending, rejected, and interrupted batches preserve the last clean state. Retrying an accepted batch does not create a duplicate effect. | Independent Tester on the integrated candidate using the real Worker, ClamAV, and PostgreSQL. |
| K3 | The working URL uses `draft-<draft_id>.<subdomain>`. A second browser can open the URL without signing in. The owner can revoke access. | Independent Tester with HTTP, Caddy, two browser sessions, and a non-preloaded test suffix. Public browser acceptance follows the release plan. |
| K4 | Editing and scanning a draft consumes zero retained versions, including after a Worker restart. | Independent Tester compares MCP version inventory and visible draft contents before and after a restart. |

## Dependencies and review

Reuse the durable upload, queue lease, Worker scanning, and immutable artifact contracts. Apply the approved concurrent batch and browser isolation rules even when customer JavaScript is enabled. F-018 owns immutable preview deployment, the 50-version policy for deployed snapshots, stale-draft deployment conflicts, and direct publication.

Historical inputs include [durable uploads](../F-004-durable-mcp-uploads/teslim-kaydi.md), [scanning and preview](../F-005-scanning-and-preview/teslim-kaydi.md), and the [project quality profile](../../quality-profile.md). The historical evidence covers the existing behavior. K1–K4 require their own evidence.

## Architecture decision

The approved [ADR 0019](../../architecture/adr/0019-working-drafts-and-platform-deployment.md) specifies HTTP customer routes beneath the platform domain and atomic draft revisions. Verify nested DNS, protected capability hostnames, browser isolation and HTTPS for the exact dashboard hostname before opening general enrollment.

T2 uses a draft-specific durable batch and immutable snapshot. The clean head refers to either a legacy sealed artifact or a snapshot owned by that draft. A successful delete-all creates a clean snapshot with an empty manifest. Worker completion commits the snapshot, revision, and recorded outcome together after verifying both the lease and captured base revision. Active draft references and batch inputs are recovery roots. F-018 consumes the typed clean snapshot when deploying a version.

T3 adds a narrow HTTP route for valid draft hostnames in both Caddy profiles. Caddy supplies trusted routing metadata and the content listener checks the exact draft and domain binding and link revocation on each request. Draft hosts receive no HTTPS redirect or certificate enrollment. The exact dashboard retains Let's Encrypt HTTPS. Verify resolved routing order, capability protection in access and error logs, legacy routes, and the signed-out browser flow on a non-preloaded test suffix.

For K3, the Architect confirmed and the Product Owner accepted that the reserved draft namespace has exactly two labels relative to the configured platform suffix. A one-label TLS-eligible platform address such as `draft-news.example.test` keeps its existing routing and TLS permission; a nested draft hostname under `example.test` cannot enroll for TLS. Draft-like names under unrelated custom domains follow their usual routing. Before freeze, verify that every draft-eligible allocation produces a URL under the configured suffix; if legacy-only allocations are reachable, keep draft creation from returning an unusable URL. This implements ADR 0019 without expanding draft serving to legacy suffixes.
