# Codomain product brief

Codomain publishes static websites prepared by a customer's AI assistant. The assistant submits ready-to-serve HTML, CSS, browser JavaScript, images, and fonts. The customer previews the site, approves the reviewed content, and publishes it. V1 serves the uploaded files directly.

## Accounts and access

Customers register, verify their email, sign in, and reset forgotten passwords through the dashboard. Registration requires explicit acceptance of the Terms and Conditions, additional rules, and disclaimers. Record the registration time, IP address, accepted policy versions, and acceptance time. Sign-in becomes available after email verification.

The dashboard shows account status with both a colored indicator and an **Active** or **Inactive** label. Account status and publication status are independent.

| Capability | Active account | Inactive account |
| --- | --- | --- |
| Sign in and view domains, versions, and personal activity history | Allowed | Allowed |
| Connect through MCP | Allowed with a valid token | Blocked, including existing tokens |
| Manage domains, versions, and MCP tokens | Allowed | Blocked |
| Keep an existing site online | Yes | Yes |
| Take an existing site offline through the dashboard | Allowed | Allowed |
| Publish or restore a site to live service | Allowed through the approval flow | Blocked |

Taking a site offline is the inactive customer's one permitted change to hosted content. It affects the selected publication. The domain record, retained versions, and other live sites are preserved.

## MCP connection

The dashboard has an MCP configuration page where customers generate, activate, and revoke tokens and read connection instructions. The raw token is displayed only when issued. Each protected request checks account status, token validity, and ownership of the target resource. Revoking a token blocks new operations with that token.

## Domains and HTTPS

Store all hostnames in one `domains` table. A Codomain subdomain, a customer-owned domain, and a customer-owned subdomain each use one record per fully qualified hostname. They share the same lifecycle and history model. The domain source determines provisioning and quota rules.

- **Codomain subdomains.** Each account initially receives an allowance of five free subdomains. Customers can create them through the dashboard or MCP, choose a name, or request a generated suggestion. Both channels check availability and enforce the same account limit and hostname uniqueness during allocation.
- **Custom domains.** Custom-domain support is paid. Customers can connect a domain they already own or purchase one through Codomain. For an existing domain, show the DNS record and target to configure at the customer's DNS provider. Customers indicate when they use wildcard routing. For a domain purchased through Codomain, routing is configured automatically.
- **HTTPS.** Customers can supply their own certificate without an additional SSL charge or purchase SSL through Codomain. Caddy manages an ACME certificate for each allocated, active platform subdomain. Wildcard certificate coverage remains a later decision.
- **Management.** Active customers can deactivate or remove their domain records through either the dashboard or MCP. Record each action in the domain's history.

## Upload, preview, versions, and publication

1. The assistant selects the customer's target site and starts an upload session through MCP. The client transfers files over authenticated HTTPS, then finalizes the session through MCP. Codex is the first supported MCP client.
2. Store uploaded files in private quarantine. Commit the accepted operation and its processing job in one PostgreSQL transaction. An identical retry returns the original operation. Reusing the same request key with different input produces a conflict.
3. The Worker validates file paths and content boundaries, scans every file with ClamAV, and records the result. Failed or incomplete scans block preview. A successful scan allows the Worker to seal the exact content for review.
4. The customer opens a time-limited, revocable preview. Customer content is served on domains isolated from dashboard credentials. Codex starts the approval request and provides a link to the Codomain dashboard. The signed-in customer explicitly confirms the reviewed content, action and target hostnames there. A change to any of these requires fresh approval.
5. Approval creates an immutable version. Publication makes the selected version live. Rollback restores a retained version. A failed publication or rollback preserves the previous live site.

The dashboard lists domains with available preview and live URLs. The detail view shows version history. Active customers can list and delete older versions through the dashboard or MCP. Inactive customers retain read access through the dashboard. The retention target is the latest **50 versions**.

## Current state and history

Keep the latest state on each account, domain, deployment, version, and publication record. Whenever a state changes, update the main record and append the transition to history **in the same transaction**. Record the entity, previous state, new state, timestamp, actor, and source, such as dashboard, MCP, Worker, or Super Admin. Removal and deletion actions remain visible in history.

Track Worker job ownership separately from product progress. A customer should be able to see that a scan finished successfully, a preview became available, a version was created, or a publication succeeded or failed. A completed scan alone never means a site is live.

Customers can view their authenticated MCP connection times and actions taken through MCP and the dashboard. Activity records include the time, action, source, affected resource, and outcome. Account histories are private. Raw tokens, passwords, and preview secrets must be excluded.

## Super Admin and configuration

Super Admin access is a privileged role. The administration panel lists accounts and shows each customer's status, Codomain subdomain count, custom domain and subdomain counts, retained version count, and total disk usage. An administrator can activate or deactivate an account or an individual domain. Administrative changes record the administrator's identity and the state transition.

Store system-wide product settings in PostgreSQL. The first setting is the free Codomain subdomain allowance per account, initially **5**. Super Admin can edit and save the value. Record its previous value, new value, timestamp, and administrator together with the update.

Each relevant application instance subscribes to configuration changes at startup and loads the current settings into memory. Normal requests use that in-memory copy. After a successful save, PostgreSQL notifies running instances to refresh their settings. An instance reloads the latest values after reconnecting so a missed notification cannot leave its cache stale. Dashboard and MCP use the same quota, with allocation enforced transactionally for concurrent requests.

## MVP operation

Run Dashboard, MCP Server, and Worker as separate processes under Docker Compose on one VPS. Keep upload state in PostgreSQL and use configured filesystem paths accessible to the processes that need them. Multiple MCP instances can handle requests for the same account.

PostgreSQL also provides the durable job queue. Workers claim eligible rows with `FOR UPDATE SKIP LOCKED`, record a time-limited lease, and commit before scanning or processing files. Another Worker can reclaim an expired lease. A stale Worker cannot complete a job after ownership changes. Retries must preserve completed work and avoid duplicate versions or publication effects. Use global positive `BIGINT` identifiers internally and decimal strings at JSON boundaries.

## Open decisions

- Define the unit for the 50-version retention limit when several domains point to one site, and how deletion or retention applies to an older version that is still live.
- Define when a removed hostname can be allocated again and how a reduced subdomain allowance affects accounts already above the new limit.
- Define which files count toward disk usage and how long activity and state histories are retained.
- Select domain and SSL providers and decide whether to support wildcard certificates for custom domains. Kubernetes is a later deployment option.
