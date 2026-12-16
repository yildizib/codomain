# F-059 · T11.04 — Enforce export restrictions end to end

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [#179](https://github.com/yildizib/codomain/issues/179)

1. Add authenticated, audited Super Admin account and site export restriction controls with a reason.
2. Reuse the owner lock and export policy to invalidate affected archives immediately, preserve the original deadline and request allowance, and rebuild only permitted data.
3. Verify filtered ZIP and JSON, independent site/account restrictions, and restriction or deletion racing archive preparation with disposable infrastructure.
4. Verify the exact candidate with local checks and all required CI jobs.
