# F-064 · T13.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md)

[Issue #193](https://github.com/yildizib/codomain/issues/193) · Beads `codomain-onc`

- The VS Code template now writes Copilot's native `mcp-config.json` with `mcpServers`. The [official reference](https://code.visualstudio.com/docs/copilot/reference/mcp-configuration) ties the previous `servers` format to a deprecated harness that will be removed in February 2027. Only template tests cover this change; the live connection is pending.
- Gemini CLI is no longer offered in the panel, and the product baseline lists six clients. The frozen F-023 and F-025 records keep the original seven as history.
- `/mcp.md` serves the shared guide. A test checks that every tool it names exists. It also explains nested results and the new draft that follows a capture. No assistant has followed it yet.
- The operator guide now gives a complete command for checking the Caddy storage size, a leftover note from [#191](https://github.com/yildizib/codomain/issues/191).

- `scripts/client-trial.sh` keeps a disposable local stack open for the trials. `scripts/client-trial.ts` creates one account and site for each client and checks every stage in a separate browser.
- A scripted MCP client, not one of the six, completed upload, capture, edit, publication, update and rollback on 2026-12-29. The browser check passed all five stages and refused `published` before publication. Private links stay out of the evidence.
- The local stack has no NFS mount, so the Worker repeatedly reports that recovery record protection failed. These trials do not cover that protection.

No client has completed the F-064 journey yet.
