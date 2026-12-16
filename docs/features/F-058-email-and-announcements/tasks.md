# F-058 · T11.03 — Checklist

[Plan](plan.md) · [Delivery record](delivery-record.md)

| Task | Beads | Status |
| --- | --- | --- |
| T11.03a — Implement SMTP administration and mail lifecycle | `codomain-rpg.1` | Verified in disposable Compose |
| T11.03b — Implement localized announcements and reporting | `codomain-rpg.2` | In progress |

- [x] Verify email template preview and test send with disposable SMTP.
- [x] Verify localized announcement drafts, preview, version history and rollback with PostgreSQL.
- [x] Verify recipient preview and independent channel eligibility counts with PostgreSQL.
- [ ] Verify static and dynamic targeting and scheduling with preference and status rechecks.
- [ ] Deliver announcements to Dashboard surfaces and email with independent state, resend and resurfacing.
- [ ] Report delivery and engagement metrics, preserve history across versions, and export CSV.
