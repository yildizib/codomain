# Codomain product brief

Codomain publishes static websites prepared by a customer's AI assistant. The assistant submits ready-to-serve HTML, CSS, browser JavaScript, images, fonts and other supported assets. The customer reviews the result before publishing it. V1 serves the submitted files directly. Customer build scripts and server-side code are outside its scope.

## Registration and access

The dashboard supports registration, sign-in and password reset. Registration requires explicit acceptance of the Terms and Conditions, additional rules and disclaimers. Reject incomplete acceptance. Record the registration time and IP address, the terms and policies accepted, and the acceptance time. Send a verification email and enable sign-in only after the customer verifies the address.

The dashboard has an MCP configuration page where the customer can generate and activate a token, see connection settings and setup instructions, and revoke the token. Reveal the raw token only at issuance. A revoked token cannot authorize a new operation. Resolve site ownership on the server for every protected request.

## Domains and TLS

- Each account can create up to five free subdomains under a common Codomain-owned parent domain. Customers can create them through either the dashboard or MCP. Both entry points enforce the same account limit.
- Customers can choose a name or request a generated suggestion. Check availability for both paths and enforce uniqueness when allocating the name, including concurrent requests.
- Custom-domain support is paid. Customers can connect a domain they own or buy a domain through Codomain. For an existing domain, show the DNS record and target to enter at the customer's DNS provider. Customers explicitly indicate if they have configured wildcard routing. Codomain does not offer a customer-facing DNS management service.
- For a domain purchased through Codomain, arrange routing automatically. The customer does not need manual DNS instructions.
- Custom domains support HTTPS. Customers can supply their own certificate without an additional SSL charge or buy SSL through Codomain. Wildcard coverage and Let's Encrypt issuance are options for platform subdomains. Certificate scope and issuance strategy are still open.

## From upload to publication

1. The assistant connects to MCP and identifies the customer's target site. MCP owns upload acceptance and transfer. One proposed flow opens a session through MCP and transfers file bytes to an authenticated HTTPS upload endpoint.
2. Store uploaded files in private quarantine. Commit the accepted operation and its durable processing job together. An identical client retry returns the original operation. Reusing a request key with different input produces a conflict.
3. The Worker validates paths and file boundaries and scans every file with ClamAV. Failed or incomplete scans block preview. On success the Worker seals the exact content so it cannot change during review.
4. The customer can open a time-limited, revocable preview of the sealed content. Serve customer content on domains isolated from dashboard credentials. MCP obtains explicit human confirmation bound to the specific action and reviewed content. A separate dashboard confirmation is unnecessary.
5. Approval creates an immutable version of the reviewed content. Publication makes the selected version live. Rollback restores a retained version. A failed publication or rollback preserves the previous live site.

## Dashboard and history

List the customer's free subdomains and custom domains with their preview and published URLs when available. Show version history in the detail view. Retain the latest 50 versions. The retention unit when multiple names point to a site, and the treatment of an older live version at the retention boundary, need a decision.

Show the customer when their MCP client connected and which operations were performed through MCP or the dashboard. Record the time, action and source. Keep account histories private and exclude raw tokens, passwords and preview secrets. Activity-log retention is a separate open decision.

## MVP operation

Run Dashboard, MCP Server and Worker as separate processes. Start with Docker Compose on one VPS. Keep MCP upload state in PostgreSQL and use configured filesystem paths accessible to the processes that need them. Multiple MCP instances should be able to handle the same account's requests. Kubernetes is a later deployment option.

PostgreSQL is the durable job queue. No separate message broker or outbox-to-broker delivery is required. Workers claim eligible jobs with `FOR UPDATE SKIP LOCKED`, record a time-limited lease and commit before scanning or processing files. Recover expired claims. Retried work must not duplicate versions or publication effects. Use positive global BIGINT identifiers internally and serialize identifiers as decimal strings at JSON boundaries.

Framework and web-server choices require a separate decision. Node.js with NestJS and Caddy on the VPS were discussed as ways to simplify deployment. Hosted site generation is a possible later feature.
