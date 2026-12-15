# F-045 · T07.04 — Serve and revoke the private draft link

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #142](https://github.com/yildizib/codomain/issues/142)

- Issue a shareable draft hostname after the first clean change and keep it across edits. Scope management to the owner, invalidate previous hostnames permanently on revocation and lifecycle changes, and preserve live publication.
- Issue the first link in the committing transaction. `draft_share` returns the current link or explicitly issues a replacement for a nonempty clean draft; `draft_link_revoke` retires it. Keep retired capabilities unique. Address changes rotate an active link and trash retires it in the site transaction.
- Resolve the active draft and its verified files from the normalized capability hostname. Check account, site and link eligibility before looking up the exact path or directory index. Fail closed with a uniform 404. Use `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`.
- Route the draft surface through Caddy on HTTP per the V1 hostname contract. Keep the resolver private and the content mount read-only. Keep the capability out of logs, never accept client-supplied internal routing metadata and do not derive a filesystem path from the request path.
- Verify stable links and current clean content, rejection and revocation, rename and trash, unrelated hosts, restricted accounts and unchanged live publication. Run Android and disposable host-based delivery checks with all required CI jobs on the fixed head.
