# F-054 · T10.02 — Customer notifications and activity

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #169](https://github.com/yildizib/codomain/issues/169)

1. Persist an owner-scoped notification inbox and channel preferences in Communications. Show unread counts, mark one or all as read, and delete individual entries. Refresh from authoritative state when the existing authenticated event stream reconnects.
2. Read private action history from Operations and retain it independently of notification expiry.
3. Connect quota crossings to Dashboard and email delivery. Enforce required channels and use durable per-credential daily acknowledgement for automatic structured MCP notices.
4. Verify ownership, concurrent updates, reconnect, channel policy, retry and retention against disposable PostgreSQL and Redis, and verify the final candidate in CI.
