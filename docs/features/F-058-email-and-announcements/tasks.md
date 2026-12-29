# F-058 · T11.03 — Checklist

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task                                                       | Beads            | Status                         |
| ---------------------------------------------------------- | ---------------- | ------------------------------ |
| T11.03a — Implement SMTP administration and mail lifecycle | `codomain-rpg.1` | Verified in disposable Compose |
| T11.03b — Implement localized announcements and reporting  | `codomain-rpg.2` | Complete                       |

- [x] Verify email template preview and test send with disposable SMTP.
- [x] Verify localized announcement drafts, preview, version history and rollback with PostgreSQL.
- [x] Verify recipient preview and independent channel eligibility counts with PostgreSQL.
- [x] Verify static and dynamic targeting and scheduling with preference and status rechecks.
- [x] Verify Dashboard and email delivery with independent state, explicit resend and resurfacing.
- [x] Report delivery and engagement metrics, preserve history across versions, and export CSV.
