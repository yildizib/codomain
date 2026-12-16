# F-058 · T11.03 — Manage email and announcements

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #177](https://github.com/yildizib/codomain/issues/177)

1. Use the Communications module for encrypted SMTP replacement, delivery metadata, retry and resend policy, and administrator template previews. Verify against disposable SMTP; preserve the previous configuration when a test fails.
2. Use the existing customer inbox, preferences, and Worker delivery boundaries for localized announcements. Verify scheduling, static and dynamic targeting, independent channels, state preservation, version rollback, and CSV reporting.
3. Verify critical paths with disposable PostgreSQL, Redis, and Mailpit, then run the mandatory checks on one fixed candidate per the [quality profile](../../quality-profile.md).
