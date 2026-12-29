# F-064 · T13.01 — Real client qualification

[Issue #193](https://github.com/yildizib/codomain/issues/193) · [Checklist](tasks.md) · [Delivery record](delivery-record.md)

1. Align the setup templates with each client's current official MCP configuration format.
2. Publish one public guide without credentials for the journey after connection, and link it from every prompt. Keep the client-specific configuration and let the assistant adapt it when its format has changed.
3. Run the production configuration in disposable services with a test account. Check each result in a browser, separately from the client's own report.
4. Connect each real client in its own container with the exact configuration that the panel issues. Fix the defects this exposes.
5. Complete the journey through MCP with a scripted client and compare every stage in a browser.
6. Freeze the candidate and repeat both checks on the same images. Record the evidence.
7. Add a short English README that says what Codomain does, which problem it solves and how. The owner added this on 2026-12-29.

## Journey through MCP

1. Connect with a token issued for the account.
2. Find a named site, edit its content and upload the files.
3. Issue a preview of the first version. Change the draft and confirm that the preview stays the same.
4. Publish the first version, then a second one.
5. Roll back to the first version.

Record the client version, revision, image identities, environment, inputs, expected and observed results and unresolved defects. Keep credentials out of the evidence.

## Approved decisions

The owner approved these on 2026-12-29:

- **Isolation:** client trials run in disposable Linux containers. This replaces the earlier plan for a separate macOS test user: the owner does not want to change anything on their Mac.
- **Scope:** the trials cover MCP, not the assistants' models. Each real client must accept the issued configuration and connect. A scripted MCP client completes the journey. No client signs in to a model, so how well an assistant follows the prompt and guide stays untested.
- **Test certificate:** only those containers trust the temporary local certificate authority.
- **Images:** early trials use locally built images. The final round uses a published release candidate, which needs separate owner approval.
- **Guide:** the owner chose client-specific configuration plus a shared guide over a generic file alone. An "other client" option in the panel is left for later.
- **Gemini CLI:** removed from V1, which leaves six clients. Google [stopped serving](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/) free, AI Pro and AI Ultra users on 2026-06-18; only paid API keys and enterprise licences still work. Antigravity is tested as an app and as a CLI.
- **Cursor:** keeps its name in the panel and documents, although its site now says ["Cursor is now Grok Build"](https://cursor.com/download). The [current documentation](https://docs.grok.com/build/agents-window/mcp) keeps `~/.cursor/mcp.json` and the format that our template uses.

## Outside this task

F-065 covers negative paths. [#162](https://github.com/yildizib/codomain/issues/162) covers real infrastructure and physical Android. Production deployment needs its own approval.
