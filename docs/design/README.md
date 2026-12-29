# Codomain panel design system

References: `docs/design/wireframes/*.dc.html` (tokens, copy, layouts). Plan: `docs/features/F-070-panel-redesign/plan.md`.

## Tokens (`apps/web/app/globals.css`)

- Colours are CSS variables (`--bg --sf --ink --mut --ln --ln2 --pr --prh --on --soft --dg --dgs --sh`) for light, `:root[data-appearance="dark"]` and the system dark preference.
- Tailwind names: `bg-bg bg-surface text-ink text-muted border-line border-line-strong bg-primary text-on-primary bg-soft text-danger bg-danger-soft shadow-overlay`.
- Radii: `rounded-control` 10, `rounded-tile` 12, `rounded-card` 16, `rounded-panel` 20. Type: `text-small text-caption text-h2`; h1 to h3 are styled globally.
- Spacing steps are 4px each (`--spacing: 4px`), because the designs are in px while the root font is 15px. Breakpoint: `desk:` applies from 861px; write mobile first. Focus: 2px primary outline, never removed.
- Appearance: storage key `codomain-appearance` (`system|light|dark`), applied by a boot script in `<head>` before first paint. Font: Instrument Sans Variable, self-hosted.
- `apps/web/app/design-tokens.test.ts` compares the tokens to the wireframe.

## Components (`apps/web/src/components/ui`)

- `Button` (default, primary, danger, quiet, link; `asChild`, `fullWidth`), `IconButton` (needs `label`, optional `dot`).
- `Field` (label, hint, error wired by aria) around `Input`, `Textarea`, `Select`; `Checkbox` has its own label.
- `Card`, `Badge`, `EmptyState`, `Notice` (info = status, danger = alert), `Progress`, `Logo`.
- `StatusMark` (shape plus text): live filled square, draft dashed square, preview solid square, off faint square, active/inactive dots, error triangle.
- `SiteTile` (decorative initial, stable colour, Turkish capitals), `SegmentedControl`, `Tabs`, `Table`.
- `Dialog` (Radix; bottom sheet on mobile), `ToastProvider` and `useToast().show(text)`.
- `PageHeader` (h1, optional muted `description`, optional right `action`) starts every page; the shell already provides the content wrapper (max 1080px, 36/40/72 padding desktop, 22/16/32 mobile, gap 32/26), so pages must not add their own.
- `List` and `ListRow` are the card with divided full-width rows (the wireframes' `.li`/`.sr`); `ListRow asChild` makes the whole row a link.
- Layout gotcha: give page grids `grid-cols-1` (not an implicit column) so wide content such as tables scrolls instead of widening the page on mobile.
- Merge classes with `cn()` from `src/cn.ts`. Add a variant to a component instead of copying markup.

## Shells and session (`src/components/shell`, `src/session`)

- `CustomerShell` and `AdminShell` take data by props. `CustomerFrame` and `AdminFrame` add the guard: loading, sign-in link, retry, then content. `guard={false}` keeps today's pages, which handle their own sign-in.
- `CustomerFrame` children may be a function receiving `{ csrfToken, signOut }`.
- The customer shell has no appearance control or sign out: the settings page must render `AppearanceControl` (`shell/appearance-control`) and a sign-out button using `signOut`.
- The admin shell keeps a dark/light toggle and sign out at the sidebar bottom; "Follow system" appears once a choice is saved.
- `useCustomerSession()` returns `{ state, unread, signOut, reload }`; `useAdminSession()` returns `{ state, signOut, reload }`. `state.status` is `loading|anonymous|error|ready`.
- `navigation.ts` holds the sections and `customerSectionFor` and `adminSectionFor`.
- `CustomerLive` (mounted by `CustomerFrame`) loads announcements, the inbox and the privacy status once and shows banners, toasts and the modal on every customer page; pages read them with `useCustomerLive()`.
- `subscribeToPanelEvents()` in `src/session/panel-events.ts` is the only way to listen to server events. All parts of a page share one stream.
- Pages that use TanStack Query wrap themselves in `PageQueryProvider` (`app/query-provider.tsx`). The cache leaves with the page, so no account data survives a sign-in as someone else; do not add a provider at the root.
- `formatBytes()` in `src/format-bytes.ts` shows sizes in decimal units, like the limits.

## Routes

- Customer: `/account` (landing, sign-in, registration, guide and overview), `/sites/manage?site=<id>` tabs for versions, SEO, redirects and settings, `/sites`, `/account/assistants`, `/account/usage`, `/account/notifications`, `/account/settings`.
- Admin: `/admin` (status) and `/admin/customers|announcements|email|limits|maintenance|administrators|audit`. One customer is `/admin/customers/[accountId]`, always opened from the list.
- Language is the saved account language (`customer-language.ts`), `/tr` forces Turkish. No locale prefixes.

## Messages (`locales/{en,tr}/<area>.json`)

- Areas: common, landing, auth, onboarding, overview, sites, site-detail, assistants, usage, notifications, settings, admin; `errors.json` serves the API.
- Use `useTranslations("area")`; keys are typed from the English files. Missing Turkish keys fall back to English, but `messages.test.ts` fails when keys or placeholders differ.

## Testing

- Component tests use `// @vitest-environment happy-dom`, Testing Library and `cleanup` in `afterEach`.
- Wrap anything using messages in `PanelIntlProvider`; mock `next/navigation` when needed.
- Query by role and name, check `aria-current`, labels and status text; never rely on colour alone.
- Existing tests use their own happy-dom `Window`: dispatch with `new window.Event(...)`.
