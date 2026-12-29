# F-070 — Rebuild the panel from the agreed designs

[Issue #195](https://github.com/yildizib/codomain/issues/195) · Beads `codomain-c9b` · [Checklist](tasks.md) · [Designs](../../design/wireframes/README.md)

## Goal

Make the customer panel, administrator panel and landing page match the owner's agreed designs without losing a function or weakening a server-side rule.

## Owner decisions (2026-12-29)

- The stored designs are the visual reference. Their client video links were removed because this repository is public.
- Product and security rules win where a design conflicts with them. Account deletion still requires the password and an email code; a data export still requires an email code.
- Assistants get one set of MCP connection details. The designs' client selection, client list and manual setup pages are not built.
- A site shows a coloured box with its initial, not a screenshot.
- No customer name is collected. The greeting has no name.
- A "Back up now" button, assistant last-used time and site screenshots are out of scope.

## Slices

1. **Foundation**, by one author: design tokens and font, UI components, customer and administrator navigation, mobile layout, appearance, language and message files.
2. **Missing data:** storage use, live and preview versions in the site list, customer list and detail with effective limits, audit log, and traffic top-ups. The audit log and customer reads are for Super Admins only. Suspension, support, limits and the other administrator actions keep their present authorization.
3. **Screens**, in parallel with separate files:
   - A: landing, sign-in, registration and onboarding
   - B: overview and sites
   - C: site detail, versions and SEO
   - D: assistants, usage, notifications and settings
   - E: administration
4. **Acceptance:** compare each screen with its design at 1280 and 390 pixels, in light and dark, in Turkish and English. Check keyboard use, focus, labels and contrast. Run the full project checks.

## Rules for every slice

- Write the failing test first. Keep existing behavior tests; change a selector only when the markup changes.
- Use the shared components and message files. Do not add colours, spacing systems or libraries inside a screen.
- Never show an internal ID, raw user agent or unlabelled status to a customer.
- Existing functions without a place in the designs go to the closest screen and are recorded in the delivery record.
