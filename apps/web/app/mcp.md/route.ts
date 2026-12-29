const guide = `# Codomain guide for AI assistants

Codomain publishes static websites. You work through its MCP tools; the customer reviews the result in a browser. This page is public and contains no credentials. Reply in the customer's language.

## Rules

- Never print the bearer token or write it to a project file, log or version control.
- Create, publish, unpublish or trash a site only when the customer asks for it.
- Send a new UUID as \`idempotencyKey\` for each change. Repeat the same key only to retry the same call.
- Most changes answer \`{"operationId":"...","result":{"status":"..."}}\`. The values named below are inside \`result\`. A call can succeed and still refuse the work, so read that \`status\` before you continue.
- When a call is rate limited, wait for the \`Retry-After\` time.

## 1. Find the site and start editing

1. Call \`sites_list\` with the site's exact \`name\`, or without a name to list all sites. If the site does not exist, ask for a subdomain and call \`site_create\`.
2. Call \`draft_read\` to get \`draftId\` and \`revision\`.
3. Call \`draft_lease_acquire\` with both values. Keep \`leaseId\` and \`workSessionId\`. These four values are the guard that every edit needs.

\`busy\` means that another session is editing; tell the customer. The lease ends after a period without activity, 15 minutes by default. Call \`draft_lease_heartbeat\` during longer work.

MCP does not return the content of site files. Edit the customer's local source files. If there are none, call \`draft_share\` and read the current pages from the private link. If it answers \`no-link\`, read the latest version through \`versions_list\` and \`preview_link_issue\`, or the live site.

## 2. Upload files

MCP calls do not carry file bytes. Send them with a separate HTTPS request.

1. Call \`upload_preflight\` with the guard and \`files\`, a list of \`{"path":"index.html","size":1234,"sha256":"<lowercase hex>"}\`. The size is in bytes. List only new or changed files; the draft keeps the others. The site needs \`index.html\` at its root.
2. If the result is \`invalid-manifest\`, fix every listed violation and try again. If it is \`admitted\`, keep \`uploadId\`.
3. Start within five minutes. Send each file in \`missing\` to the origin of the MCP endpoint:

\`\`\`
PUT /mcp/upload/{siteId}/{uploadId}/{sha256}
Authorization: the same bearer token as the MCP connection
Content-Type: application/octet-stream

<raw file bytes>
\`\`\`

   A \`422\` answer means that the bytes do not match the size or hash that you declared. After \`404\` or \`409\`, call \`draft_read\` and start again with a new preflight.

4. Call \`upload_resume\` to list the files that are still missing.
5. Call \`upload_commit\`, even when no file was missing. Then call \`operation_status\` with its \`operationId\` until the status is \`completed\` or \`failed\`.

A completed upload returns the private \`draftUrl\` and increases the draft \`revision\` by one. Use the new revision in the guard, or call \`draft_read\` again. A failed upload leaves the draft unchanged; start again with a new preflight.

An upload cannot remove a file. To remove one, ask the customer first, call \`draft_reset\` with the target \`{"kind":"empty"}\`, get a new guard and upload the complete site.

If you cannot send HTTPS requests, ask the customer for permission. If that is not possible, say so; do not report the files as uploaded.

## 3. Share a fixed preview

Call \`version_capture\` with the guard and a short \`description\`. It returns \`versionId\` and a private \`previewUrl\`. That preview does not change when the draft changes. The draft link shows the current draft instead. If \`previewUrl\` is \`null\`, call \`preview_link_issue\` with the \`versionId\`.

A capture with changes also replaces the draft with a copy that has a new \`draftId\`, and your lease ends. Before the next edit, call \`draft_read\` and \`draft_lease_acquire\` again. The status \`reused\` means that nothing changed since the last version; the draft and lease stay valid.

For an older version that is not live, call \`preview_link_issue\`.

## 4. Publish

- To publish the version that the customer approved, call \`version_publish\` with its \`versionId\`.
- To capture and publish the current draft in one step, call \`draft_publish\` with the guard and a \`description\`. It replaces the draft in the same way as a capture.

## 5. Roll back

Call \`versions_list\`, choose the earlier version with the customer and call \`version_publish\` with its \`versionId\`. The draft stays as it is unless you also send \`replacement\`.

## Finish

If you still hold a lease, call \`draft_lease_release\` with the current guard. Give the customer the links and say what is live now.
`;

export function GET() {
  return new Response(guide, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
