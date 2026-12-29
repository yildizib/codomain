# F-064 · T13.01 — MCP qualification

[Issue #193](https://github.com/yildizib/codomain/issues/193) · [Checklist](tasks.md) · [Delivery record](delivery-record.md)

On 2026-12-29 the owner decided that V1 has no client-specific settings. Codomain gives one set of MCP connection details that works for any assistant, and each assistant configures itself from them. This replaces the earlier plan for a tested template per client.

1. Give one setup prompt with plain connection details: server name, transport, URL and bearer header. Name no assistant product.
2. Publish one public guide without credentials for the journey after connection, and link it from the prompt.
3. Run the production configuration in disposable services with a test account. Check each result in a browser, separately from the MCP client's own report.
4. Complete the journey through MCP with a scripted client and compare every stage in a browser.
5. Freeze the candidate and repeat both checks on the same images. Record the evidence.
6. Add a short English README that says what Codomain does, which problem it solves and how. The owner added this on 2026-12-29.

## Journey through MCP

1. Connect with a token issued for the account.
2. Find a named site, edit its content and upload the files.
3. Issue a preview of the first version. Change the draft and confirm that the preview stays the same.
4. Publish the first version, then a second one.
5. Roll back to the first version.

Record the scripted client version, revision, image identities, environment, inputs, expected and observed results and unresolved defects. Keep credentials out of the evidence.

## Approved decisions

The owner approved these on 2026-12-29:

- **No client-specific settings:** there is no client selector, no client list and no template per client. This replaces the earlier decision to keep a tested template per client. No assistant is tested one by one, and how well an assistant follows the prompt and guide stays untested.
- **Scope:** the checks cover MCP, not assistants' models. A scripted MCP client completes the journey.
- **Isolation:** the services run in disposable containers. The trials install nothing and change no settings on the owner's Mac.
- **Test certificate:** only the trial scripts use the temporary local certificate authority. No user account trusts it.
- **Images:** early trials use locally built images. The final round uses images built from the merged `develop` commit and run by digest. The owner decided on 2026-12-29 that only code goes to GitHub for now, and that the server builds and runs the images itself from the Docker files, so no images are published. This replaces the earlier plan for a published release candidate. [F-071](../../tasks.md) prepares the server build, and F-066 repeats this journey on the images built there.
- **Gemini CLI:** removed from V1 earlier the same day (decision `00.238`).

## Outside this task

F-065 covers negative paths. [#162](https://github.com/yildizib/codomain/issues/162) covers real infrastructure and physical Android. Production deployment needs its own approval.
