# F-017 Working drafts

Status: Draft awaiting architectural review. Product scope approved for the Codomain plan revision.

An active customer can give their AI a site to edit and can share a stable working URL. Each clean batch becomes visible at that URL without consuming a retained version. A batch is a set of additions, replacements, and deletions submitted together.

## Acceptance criteria

| ID | Required behavior | Evidence and stage |
| --- | --- | --- |
| K1 | MCP starts an owned draft from the latest deployed preview, from the live version when there is no deployed preview, or from an explicitly selected retained version. A site without any of these starts empty. | Independent Tester on the integrated candidate using PostgreSQL and the normal MCP entry point. |
| K2 | A complete batch becomes visible atomically after Worker validation and ClamAV scanning. Pending, rejected, and interrupted batches preserve the last clean state. Retrying an accepted batch does not create a duplicate effect. | Independent Tester on the integrated candidate using the real Worker, ClamAV, and PostgreSQL. |
| K3 | The working URL uses the proposed `draft-<draft_id>.<subdomain>` hostname. A second browser can open the URL without signing in. The owner can revoke access. | Independent Tester with HTTP, Caddy, and two browser sessions. Public hostname and HTTP route evidence belongs to release acceptance. |
| K4 | Editing and scanning a draft consumes zero retained versions, including after a Worker restart. | Independent Tester compares MCP version inventory and visible draft contents before and after a restart. |

## Dependencies and review

Reuse the durable upload, queue lease, Worker scanning, and immutable artifact contracts. The Architect must assess safe handling of concurrent batches and the draft hostname and HTTPS design, including browser isolation from the dashboard when customer JavaScript is enabled. F-018 owns immutable preview deployment, the 50-version policy for deployed snapshots, stale-draft deployment conflicts, and direct publication.

Historical inputs include [durable uploads](../F-004-durable-mcp-uploads/teslim-kaydi.md), [scanning and preview](../F-005-scanning-and-preview/teslim-kaydi.md), and the [project quality profile](../../quality-profile.md). The historical evidence covers the existing behavior. K1–K4 require their own evidence.

## Architecture decision

The approved [ADR 0019](../../architecture/adr/0019-working-drafts-and-platform-deployment.md) specifies HTTP customer routes beneath the platform domain and atomic draft revisions. Verify nested DNS, protected capability hostnames, browser isolation and HTTPS for the exact dashboard hostname before opening general enrollment.
