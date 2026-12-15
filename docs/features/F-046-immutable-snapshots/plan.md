# F-046 · T08.01 — Capture immutable snapshots

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #145](https://github.com/yildizib/codomain/issues/145)

- **K1:** Capture a guarded clean draft with root `index.html`, a nonempty change summary and validated versioned settings. Atomically allocate a site-local version number, retain verified references, issue a fixed preview and replace the draft, lease and old draft link. Verify persistence, rollback and concurrent guards in PostgreSQL.
- **K2:** Reuse matching retained content and settings without rotating the draft or consuming a version slot. Never revive a revoked preview. Verify settings-only changes and independent draft edits against a frozen preview.
- **K3:** Extend private Caddy delivery to previews with exact paths, authorization before lookup, no indexing and preview cache policy. Verify revocation, lifecycle and unchanged live state with HTTP, MCP and Android acceptance.

Use the fixed-head single-agent verification and CI gates in the [quality profile](../../quality-profile.md). Retention trimming and safe resets are tracked by F-047; live publication remains a separate phase.
