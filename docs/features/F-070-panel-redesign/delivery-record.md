# F-070 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Designs](../../design/README.md)

[Issue #195](https://github.com/yildizib/codomain/issues/195) · Beads `codomain-c9b`

## Delivered

- The landing page, sign-in, registration, onboarding, customer panel and administration follow the agreed designs in Turkish and English, light and dark, desktop and mobile.
- Each page opens one shared event stream. Cached account data stays within a page, so it cannot survive a sign-in as another customer.
- An unclear traffic top-up keeps its exact input when the dialog is reopened, so a retry cannot credit it twice. Leaving the customer page forgets it; check the audit log before trying again.
- Administration shows and accepts decimal MB and GB.
- The customer page refreshes in place after a top-up, suspension or limit change, so the confirmation stays visible.
- An unanswered publication, rollback, unpublication or draft reset repeats with the same request key after its dialog is reopened on the same site page.
- Dialogs return focus to the control that opened them.

## Evidence

Checked on 2026-12-29. The build, tests and coverage ran again after the fixes for the first review; the screen comparison and the axe runs came before them:

- `build`, `typecheck`, `lint`, `format:check`, `check:boundaries`, `check:contracts`, `test:docs` and `test` pass: 175 files and 769 tests.
- Changed executable lines are 87.77% covered (2239 of 2551).
- Screens were rendered with sample data in an isolated browser and compared side by side with the designs.
- The automated WCAG 2.1 A and AA check (axe) reports no violations in the final customer and administration runs. It does not replace a manual accessibility review.

Not checked: a production image build, a screen reader, and keyboard use of the permanent-delete, issued-key and administration dialogs. The screens were not compared against a live API.

## Accepted differences from the designs

- Sites show a coloured initial instead of a thumbnail, and the greeting has no name.
- Assistants have one set of connection details, so the client list, client selection and manual setup screens have no counterpart.
- The landing page has no videos. Onboarding has six steps.
- The overview has an assistants and usage section and no copy-link button.
- Site detail has no buttons to create a version or open the draft.
- Settings have no name field or password change.
- The limits page cannot show the current defaults because the API does not return them.
- Administrators have no name, last sign-in or recovery-code renewal. Announcements have no read rate.
- Maintenance has no state per service, and the status page shows CPU as load averages.
