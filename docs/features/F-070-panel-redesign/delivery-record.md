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
- The language saved on the account applies on every customer page, and the language switch saves to the account.
- Saving redirects or the single-page setting after the draft changed elsewhere takes the new revision. Unsaved redirects stay unless the stored ones changed too.
- The status page counts an expired certificate and a missing backup, and does not say the system is running while a service is down.

## Evidence

Checked on 2026-12-29. The build, tests and coverage ran again after the fixes for both reviews; the screen comparison and the axe runs came before them:

- `build`, `typecheck`, `lint`, `format:check`, `check:boundaries`, `check:contracts`, `test:docs` and `test` pass: 175 files and 775 tests.
- Changed executable lines are 87.75% covered (2242 of 2555).
- Screens were rendered with sample data in an isolated browser and compared side by side with the designs.
- The automated WCAG 2.1 A and AA check (axe) reports no violations in the final customer and administration runs. It does not replace a manual accessibility review.

Not checked: a production image build, a screen reader, and keyboard use of the permanent-delete, issued-key and administration dialogs. The screens were not compared against a live API.

## Follow-up fixes (#198)

[Issue #198](https://github.com/yildizib/codomain/issues/198) · Beads `codomain-dya`

The first group of review notes is fixed:

- A browser that blocks or refuses `localStorage` no longer breaks the panel. The language and appearance then last until the page is reloaded.
- Every customer page reads the session again when the event stream reports `refresh` or fails. Sign-in as another customer starts the page again with the new session, a sign-out shows the sign-in link, and an outage changes nothing. The unread badge follows the loaded inbox. A stream the server refused is opened again after ten seconds.
- A one-time assistant key stays on the page until its Done button, also when other keys are changed or created.
- Administration stays closed, with a retry, until the server says whether a support session is active.
- Repeating a traffic top-up that was already applied reports that result even after the month changed. When the server refuses a repeat, the administrator can discard the request after checking the audit log.

The other notes stay open in the issue.

## Accepted differences from the designs

- Sites show a coloured initial instead of a thumbnail, and the greeting has no name.
- Assistants have one set of connection details, so the client list, client selection and manual setup screens have no counterpart.
- The landing page has no videos. Onboarding has six steps.
- The overview has an assistants and usage section and no copy-link button.
- Site detail has no buttons to create a version or open the draft.
- The traffic warning does not say that only this site closes, because a shared pool can close every site.
- Settings have no name field or password change.
- The limits page cannot show the current defaults because the API does not return them.
- Administrators have no name, last sign-in or recovery-code renewal. Announcements have no read rate.
- Maintenance has no state per service, and the status page shows CPU as load averages.
