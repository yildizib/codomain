# F-064 · T13.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md)

[Issue #193](https://github.com/yildizib/codomain/issues/193) · Beads `codomain-onc`

## Superseded work

On 2026-12-29 the owner decided that V1 has no client-specific settings. The earlier per-client template work in this branch is superseded. This covers the client list, the client selector in the panel, the per-client configuration formats, the VS Code format change and the plan to connect each real client. The panel now gives one set of connection details and each assistant configures itself from it. The frozen F-023, F-025 and F-041 records keep the earlier decisions as history.

## Delivered

- `/mcp.md` serves the shared guide. A test checks that every tool it names exists. It also explains nested results and the new draft that follows a capture. No assistant has followed it yet.
- The operator guide now gives a complete command for checking the Caddy storage size, a leftover note from [#191](https://github.com/yildizib/codomain/issues/191).
- `scripts/client-trial.sh` keeps a disposable local stack open for the trials. `scripts/client-trial.ts` creates an account and site and checks every stage in a separate browser. The stack uses fixed local ports, so only one trial can run at a time.
- `scripts/client-journey.ts` is the scripted MCP client. It uses `@modelcontextprotocol/sdk` 1.32.2 and only the issued endpoint and token. It writes the client version, revision, image identities each step's result and whether the journey completed, without tokens, private links or site identifiers.
- With `CODOMAIN_TRIAL_VERSION`, `client-trial.sh` runs the published images by digest. It refuses images that were not built from the checked-out revision.
- On 2026-12-29 the client completed the journey on `linux/amd64` images of `362e011`, pulled by digest from a temporary local registry. This rehearsed the candidate round; it did not use a published release candidate. An earlier draft of the client had completed it on a local build, before two fixes to its record.
- The guide says how to get a link when a capture returns none, and a failed trial step no longer leaves its panel session open.
- An earlier scripted MCP client completed upload, capture, edit, publication, update and rollback on 2026-12-29 on a local build. The browser check passed all five stages and refused `published` before publication. Private links stay out of the evidence.
- Before that decision, Claude Code 2.1.358 connected from a container on 2026-12-29 with its earlier template, without a model login. Cursor CLI 2026.12.23 connected and listed 30 tools in one run; a repeat without the test certificate installed failed, so the result was not confirmed. Codex, Copilot, Antigravity and OpenCode read their configuration, but no connection was shown. No assistant has used the current prompt.
- The local stack has no NFS mount, so the Worker repeatedly reports that recovery record protection failed. These trials do not cover that protection.

## Pending

The release candidate has not been qualified yet. Results for the frozen candidate are not recorded here.
