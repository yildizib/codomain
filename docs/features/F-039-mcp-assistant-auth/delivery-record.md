# F-039 · T06.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md)

Issue #124; Beads `codomain-2ez`; branch `feat/124-mcp-assistant-auth` from verified `develop` at `506d935ad7cb1b26f9890df86918ac84e7a260ad`. Acceptance evidence is pending.

The disposable Compose edge terminates TLS on `https://localhost:8443` (customize the published port with `CODOMAIN_HTTPS_PORT`). MCP uses `/mcp` on that origin; its plaintext counterpart responds with 403. Local clients should trust the disposable Caddy authority for the intended session rather than disabling certificate verification. The Worker protects token lifecycle records on the existing independent recovery mount; loss of that mount leaves database enforcement active and protection pending.
