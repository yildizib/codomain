# F-063 · T12.04 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #187](https://github.com/yildizib/codomain/issues/187)

- Started `feat/187-scoped-recovery` from verified `develop` at `0d5a0c9b64ebd5ce2ef77423a01bb4a1bf768854`. Beads: `codomain-22s`.
- The existing authorization binds the administrator, session, scope, backup manifest and preview. The next steps are to produce the verified preview and consume that authorization at the transactional replacement boundary.
- Verified staging now returns a stable SHA-256 digest of the selected manifest chain. Targeted tests established that equivalent JSON property order preserves the digest and that a change to an ancestor changes it. All 11 staging and capture tests passed, along with build, typecheck, lint and documentation link checks.
