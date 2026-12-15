# F-037 · T05.01 — Allocate sites and addresses atomically

[Task register](../../tasks.md#phase-05--sites-and-platform-domains) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #117](https://github.com/yildizib/codomain/issues/117)

Follow the [site rules](../../product.md#4-sites-names-and-addresses) and [capability ownership and locking](../../architecture.md#capability-ownership).

1. Validate a trimmed display name, its case-insensitive owner key, the canonical platform label and the optional description. Reject malformed labels before checking availability.
2. Compose the Sites, Usage, Content and Operations ports through a single PostgreSQL transaction: lock owner capacity, recheck owner eligibility, claim the owner name and global hostname, create the site and its empty draft, and append attributable activity. Keep the MCP tool integration under F-040.
3. Reject capacity exhaustion without removing sites, and retain mandatory address reservations independently of administrator-managed reservations. Confirm the mandatory deployment label set before acceptance; the baseline specifies protection but does not enumerate every label. Offer five currently available labels if the requested one is unavailable; never claim a suggested label automatically.
4. Use independent connections to race for a hostname and for the final owner slot. Check owner isolation, failed-transaction cleanup, and the Android Chrome customer flow. Verify the fixed head with the required checks.
