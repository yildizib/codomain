# F-063 · T12.04 — Checklist

[Plan](plan.md) · [Delivery record](delivery-record.md)

- [x] T12.04a: Preview and audit account, site and version restores. Protect existing state and unrelated accounts.
  - [x] Produce a read-only account, site or version impact preview bound to the verified load, selected target, current scope and independent protection records.
  - [x] Expose the verified preview in Super Admin and bind password and OTP authorization to its exact target, manifest and preview digest.
  - [x] Consume the authorization when replacing the scope after checking the preview again and taking a verified backup.
  - [x] Verify an occupied, untrashed version over the protected Worker entry point: verified prior backup, stale and concurrent write conflicts, rollback and one-use grant consumption.
  - [x] Restore an absent version under its archived ID and number, refuse permanently deleted versions, and claim the grant for one bounded run.
  - [x] Replace or restore a site with its address, versions and draft. Keep current restrictions, limits and unrelated sites.
  - [x] Replace or restore an account with all its sites in one transaction. Keep current credentials and restrictions, and return an absent account with access closed.
  - [x] Connect apply to Super Admin through a one-use recovery Worker, with progress and a durable or explicitly unknown outcome.
- [ ] T12.04b: Test conflicts, failed validation, rollback and current restrictions. Require this evidence before closing phase 12.
