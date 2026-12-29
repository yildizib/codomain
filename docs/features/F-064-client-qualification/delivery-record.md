# F-064 · T13.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md)

[Issue #193](https://github.com/yildizib/codomain/issues/193) · Beads `codomain-onc`

## Superseded work

On 2026-12-29 the owner decided that V1 has no client-specific settings. The earlier per-client template work in this branch is superseded. This covers the client list, the client selector in the panel, the per-client configuration formats, the VS Code format change and the plan to connect each real client. The panel now gives one set of connection details and each assistant configures itself from it. The frozen F-023, F-025 and F-041 records keep the earlier decisions as history.

## Delivered

- `/mcp.md` serves the shared guide. A test checks that every tool it names exists. It also explains nested results and the new draft that follows a capture. No assistant has followed it yet.
- The operator guide now gives a complete command for checking the Caddy storage size, a leftover note from [#191](https://github.com/yildizib/codomain/issues/191).
- `scripts/client-trial.sh` keeps a disposable local stack open for the trials. `scripts/client-trial.ts` creates an account and site and checks every stage in a separate browser. The stack uses fixed local ports, so only one trial can run at a time.
- `scripts/client-journey.ts` is the scripted MCP client. It uses `@modelcontextprotocol/sdk` 1.32.2 and only the issued endpoint and token. It writes the client version, revision, image identities, each step's result and whether the journey completed, without tokens, private links or site identifiers.
- With `CODOMAIN_TRIAL_VERSION`, `client-trial.sh` runs the published images by digest. It refuses images that were not built from the checked-out revision.
- On 2026-12-29 the client completed the journey on `linux/amd64` images of `362e011`, pulled by digest from a temporary local registry. This rehearsed the candidate round; it did not use a published release candidate. An earlier draft of the client had completed it on a local build, before two fixes to its record.
- The guide says how to get a link when a capture returns none, and a failed trial step no longer leaves its panel session open.
- An earlier scripted MCP client completed upload, capture, edit, publication, update and rollback on 2026-12-29 on a local build. The browser check passed all five stages and refused `published` before publication. Private links stay out of the evidence.
- Before that decision, Claude Code 2.1.358 connected from a container on 2026-12-29 with its earlier template, without a model login. Cursor CLI 2026.12.23 connected and listed 30 tools in one run; a repeat without the test certificate installed failed, so the result was not confirmed. Codex, Copilot, Antigravity and OpenCode read their configuration, but no connection was shown. No assistant has used the current prompt.
- The local stack has no NFS mount, so the Worker repeatedly reports that recovery record protection failed. These trials do not cover that protection.

## Final round on local images

On 2026-12-29 the journey was repeated on images built from the merged `develop` commit `30821a9d2a6401421bcc9b3b694eab0e72aae728`, with a clean checkout. The images were built on the owner's Mac for `linux/amd64`, pulled by digest from a temporary local registry and never published.

- **Client:** `@modelcontextprotocol/sdk 1.32.2` on Node.js v26.15.1, MCP protocol 2025-11-25.
- **Input:** one new account, one site and two single-page uploads.
- **MCP result:** discovery, upload, capture, edit, publication, update and rollback all completed.
- **Browser result:** all five stages passed. The first version's preview did not change when the draft changed, the live page matched the approved preview, and rollback restored it. The check refused `published` before publication.
- **Redaction:** the records contain no token, password or email address.

| Image   | Digest                                                                    |
| ------- | ------------------------------------------------------------------------- |
| web     | `sha256:0b17ceefe2cb9cc75e908d115c2c46436ef519b15718091ba6e94a8c825a72c1` |
| api     | `sha256:8b105a6daaae37dcc3e776b251296ff6f5abb8bfaef4b45326f413cb11e4b8a9` |
| mcp     | `sha256:2aee5fb342cf2b2281f98f061a61ab73509f5f2cb78f721bcda7de5f71b04421` |
| worker  | `sha256:4a240422af5bc6db828e54b2f4ad1f1d3c47142c20682f7fe86b8dda04f33a22` |
| scanner | `sha256:2124ed769605156c14e624b7a76e2ccceb1d0bde85e5ef0a8fac85b3a58673fe` |

## Carried forward

The owner decided on 2026-12-29 that no images are published: the server builds and runs them from the Docker files. A later build of the same code can have different digests, so this round does not qualify the images built on the server. F-071 prepares that build, and T14.01a repeats the journey on its images before the first deployment opens.
