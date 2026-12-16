# F-062 · T12.03 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [#185](https://github.com/yildizib/codomain/issues/185)

- Created `feat/185-full-recovery` from verified `develop` at `3d9693077fef7b96e91b796367323cee3f5c6237`. Beads: `codomain-z8u`. Implementation depends on the F-061 recovery point and witness interfaces.
- Added the read-only `restore.sh inspect` command. Shell fixtures distinguished empty, occupied and unavailable targets, including labelled and unlabelled resources. With real Docker Compose, the same disposable target changed from `empty` to `occupied` when its expected content volume was created without a Compose ownership label. The fixture volume and scratch directory were verified removed.
- Rebased onto `develop` at `0f87c0b1b7407f0d111fc9eb6decabc58889b308` after F-061. The Worker stages a verified point's database dump, content, configuration and TLS data in a newly created directory. It rechecks each object's decoded size and digest and removes its own partial staging directory after an error. Twelve targeted tests passed across capture/staging, object checks and witness verification; build, typecheck, lint, dependency boundaries and documentation checks passed.
- The `restore.sh stage` command now gates materialization on the independent ledger witness. The rendered Compose service had no network or secrets, mounted the three independent inputs read-only, and exposed only the designated staging directory for writes. Shell fixtures proved an incomplete witness prevents staging. Fourteen targeted tests passed with the Worker CLI.
