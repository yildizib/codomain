# F-063 · T12.04 — Scoped administrator recovery

[Issue #187](https://github.com/yildizib/codomain/issues/187) · [Checklist](tasks.md) · [Delivery record](delivery-record.md)

1. Materialize and reconcile the verified recovery point in isolation. Bind the scope and impact preview to the verified chain, current target evidence and independent safeguards.
2. Reuse the administrator password and email OTP flow. Require its single-use authorization for the exact manifest, preview and target. Recheck the current administrator, protection records and affected scope before replacement.
3. Fence serving and writes in the selected scope. Verify its pre-restore backup before applying a transactional replacement. Reject ownership and hostname conflicts. Preserve current restrictions and allocation floors, invalidate private links in scope, and retain unrelated data and sessions.
4. Exercise account, site and version replacement, rollback and concurrent changes with disposable PostgreSQL and application verification. Audit the acting administrator and preserve the final candidate evidence.

## Approved decisions

The owner approved these on 2026-12-29:

- **Replacement:** current sites and versions absent from the recovery point leave the selected scope. The preview lists them as losses and the pre-restore backup keeps them. No permanent deletion record is written, so they stay recoverable.
- **Panel execution:** an operator starts a one-use recovery Worker attached to the isolated source. The panel request reaches it through the current private Redis. The API gets no access to backups or the isolated database.
- **Run deadline:** the first run claims the grant for its exact command and extends it once, to 60 minutes. A failed run can retry only that command within the same deadline.

## Site replacement rules

- **Replaced:** settings, address, live selection, versions, draft and file references.
- **Regenerated:** draft ID, private link credentials and SEO reports.
- **Kept:** suspension and deletion fields, version limits and counter, activity, usage, receipts and exports. A restored address is appended to the address history as a reversion, and the replaced address stays reserved for two hours.
- **Closed:** draft lease, pending uploads and the draft link.
- **Refused:** a current or archived site in trash, a permanently deleted site or archived version, and an address or name used by another site. Archived versions in trash return to trash with a new seven-day window.

## Account replacement rules

- **Replaced:** language and onboarding progress, plus every site under the site rules above. All sites change in one transaction, so they may exchange names and addresses with each other.
- **Removed:** sites created after the recovery point, with their drafts, versions, links and address history. Their addresses stay reserved for two hours. Sites already being purged are left alone.
- **Kept:** email, consent, password, session version, sign-in code setting, Google link, MCP tokens, notification choices, suspension and deletion fields, limits, activity and usage.
- **Trash:** a site archived in trash returns to trash with a new seven-day window. The owner approved this on 2026-12-29.
- **Absent account:** returns with its archived profile, consent, restrictions and notification choices. Access is closed: no password, renewal required, sessions invalid, and no Google link or MCP token. Limits return to their defaults.
- **Refused:** a restricted or deletion-pending owner, a permanently deleted account, site or archived version, and an archived email, name or address used outside the account.
