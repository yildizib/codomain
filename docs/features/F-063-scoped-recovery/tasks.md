# F-063 · T12.04 — Checklist

[Plan](plan.md) · [Delivery record](delivery-record.md)

- [ ] T12.04a: Preview and audit account, site and version restores. Protect existing state and unrelated accounts.
  - [x] Produce a read-only account, site or version impact preview bound to the verified load, selected target, current scope and independent protection records.
  - [x] Expose the verified preview in Super Admin and bind password and OTP authorization to its exact target, manifest and preview digest.
  - [ ] Consume the authorization when replacing the scope after checking the preview again and taking a verified backup.
  - [ ] Verify the first replacement slice: an occupied, untrashed version over the protected Worker entry point. Account, site and absent-version replacement remain open.
- [ ] T12.04b: Test conflicts, failed validation, rollback and current restrictions. Require this evidence before closing phase 12.
