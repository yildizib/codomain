# F-050 · T09.02 — Resolve and serve customer content

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #156](https://github.com/yildizib/codomain/issues/156)

- **K13:** Authorize the active surface before selecting a response. Apply redirects, exact files, directory indexes, SPA fallback and custom 404s in the approved order. Preserve status and case across the Caddy boundary.
- **K17:** Apply versioned routing and site-wide live indexing. Generate managed discovery files when customer files are absent. Revalidate the selected live representation after publication and rollback.
- Verify redirect conflicts, private link eligibility, case-only misses, Android navigation, and Range and conditional HTTP behavior. Measured traffic enforcement belongs to T09.03.
