# ADR 0007: MCP upload and dashboard approval

**Status:** Accepted

## Context

[ADR 0003](0003-durable-uploads-and-reviewed-artifacts.md) defines the durable handoff from MCP to Worker and requires explicit approval of the reviewed artifact. Codex is the first supported MCP client. An MCP tool caller can invoke tools with a customer token, so the publication decision needs an authenticated customer action outside the tool invocation.

## Options considered

- Carry files in tool-call payloads or use MCP for upload control with a separate authenticated HTTPS byte stream.
- Use the client's tool confirmation as the publication decision or let the customer confirm the MCP request in an authenticated dashboard.

## Decision

Use Streamable HTTP for the Codex MCP connection. Start and finalize uploads through MCP. Send file bytes separately over HTTPS through Caddy to the MCP process. The start request identifies the site, an idempotency key and a manifest of relative paths, byte lengths and SHA-256 digests. Return an upload identifier and file transfer locations on the configured Codomain origin. Transfer requests use the Codomain MCP bearer credential in the Authorization header. The identifier and transfer URL confer no access on their own. Check active account, valid token, session scope and site ownership throughout the transfer and at finalization.

Check uploaded file identifiers, sizes and digests against the manifest before accepting the operation. Only acknowledge acceptance after all bytes are durable in private quarantine and PostgreSQL has committed the upload and processing job together. An interrupted transfer remains incomplete and can resume from another MCP instance. An identical finalized retry returns the original operation, and changed input under the same request key conflicts. Workers still validate actual file paths and content and scan every file before sealing it.

After the Worker seals an artifact, a protected MCP request creates a pending approval and returns a Codomain dashboard URL and an approval identifier. Keep this decision pending across MCP calls. The dashboard presents the sealed preview, intended action and exact site and affected hostname set to the same verified, active customer. Opening the URL or preview only displays information. An explicit authenticated dashboard action records confirmation. The approval URL confers no access and the MCP token cannot confirm approval.

Bind the pending approval to the customer, site, immutable artifact identifier and digest, action, affected hostname identifiers and expiry. Persist the customer decision with its actor and timestamp. The invoking MCP credential and ownership must still be valid when applying the action. Within the publication transaction, compare the binding to the intended action and current target set, then consume the approval with the applicable version and publication transitions. An identical retry can recover an existing outcome without a second effect. Missing, expired, denied, consumed or mismatched approval prevents a new effect. When the artifact, action or target changes, obtain fresh approval. Failed application preserves the previously live version.

## Client compatibility

Codex CLI 0.154.0 exposes Streamable HTTP and bearer-token environment configuration in `codex mcp add --help`. The [Codex MCP documentation](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) describes remote server registration. Return the dashboard link in the ordinary MCP result so the customer can open it even on clients without URL elicitation. The [Codex elicitation implementation](https://github.com/openai/codex/blob/rust-v0.154.0/codex-rs/codex-mcp/src/elicitation.rs) includes URL handling, policy-dependent rejection and automatic acceptance for eligible empty-form prompts. An optional client prompt can direct the customer to the dashboard. Client prompts, agent messages and tool parameters leave the request pending until the dashboard records the customer's confirmation.

F-004 verifies a Codex client can start and finalize a real upload via Caddy with an HTTPS transfer performed by a credential-aware client in an environment authorized for network and local file access. F-006 verifies the same client can initiate the request, hand off the dashboard URL and retrieve the result after the customer confirms. Include one changed-artifact or changed-target case that requires fresh approval. The CLI configuration and source checks establish the integration surface. End-to-end Codomain behavior requires the implemented services.

## Contract examples

- Codex starts an upload for site S and transfers all bytes named in manifest M. MCP finalizes operation U after the quarantine write and operation/job commit. An identical retry returns U. A clean scan seals artifact A. Codex requests publication of A for hostname H. The signed-in customer confirms A and H on the dashboard, and applying that matching request publishes A exactly once.
- If Codex requests artifact B or the affected hostname set changes from H to H and J after the customer confirms A for H, the approval cannot be applied. The existing live version stays in place and Codex must initiate a fresh approval for the changed request.

## Consequences

The MCP process owns acceptance and serves the transfer boundary. The dashboard owns the customer decision. PostgreSQL provides durable transfer, approval and publication state across process instances. This adds a dashboard interaction for each publication decision and supports clients that can invoke tools and hand off a link.
