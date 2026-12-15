# F-047 · T08.02 — Rolling retention and safe draft resets

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #148](https://github.com/yildizib/codomain/issues/148)

- **K1:** Under the capture lock, enforce rolling retention (default 50, minimum 2), reject growth above a reduced limit, and protect the live version. Keep version numbers monotonic after purging. Verify limits 2 and 50 and fail without evicting anything on an invalid capture.
- **K2:** Retire previews when versions enter seven-day trash. Permit confirmed deletion and purge and capacity-checked restore on the Dashboard only. Restore original version numbers without reviving previews; release bytes only when references permit.
- **K3:** Resolve selected, latest, live or empty targets under the same lock. For dirty drafts, require an explicit save, discard or cancel decision. Save and reset atomically; reject a save that would evict the selected target.
- Apply the [fixed-head quality gates](../../quality-profile.md). Verify concurrency, rollback and ownership in PostgreSQL, HTTP and Android; preserve live publication.
