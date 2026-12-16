# F-061 · T12.02 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [#183](https://github.com/yildizib/codomain/issues/183)

- Started `feat/183-independent-recovery` from verified `develop` at `2c061d6aa6626f72f06f06d5d6faa74b3d304cdb`. Beads: `codomain-uqm`.
- The Worker now requires an exact NFS mount and checks the filesystem type before protecting deletion and security records. A local bind, neighbouring path, root filesystem or a fallback filesystem after a mount change fails closed. Ten targeted tests passed across the mount guard and Worker expiry; the build, TypeScript, boundary and documentation-link checks passed.
- Added the capture command and verified the compressed, content-addressed object store with temporary files. A complete manifest and success timestamp appear only after every referenced object and ancestor passes verification. Corrupt ancestors, unavailable independent storage and symlinked input fail without advancing the prior success record. Retention selection preserves required ancestors. The targeted capture, mount, object, retention and Worker suite passed 21 tests. The host-side PostgreSQL capture, pruning, alerts and ledger continuity remain open.
