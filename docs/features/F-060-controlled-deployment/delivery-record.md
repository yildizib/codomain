# F-060 · T12.01 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md) · [#181](https://github.com/yildizib/codomain/issues/181)

- Started `feat/181-controlled-deployment` from verified `develop` at `b2249373aa3ee47f3fa1348328680ae3e1b1de60`. Beads: `codomain-0mb`.
- After F-059 merged, rebased the planning commit onto verified `develop` at `2c061d6aa6626f72f06f06d5d6faa74b3d304cdb`.
- Added the manually dispatched GHCR image workflow, [production Compose model and preflight](../../../deployment/production/README.md), protected-file secret loading, read-only TypeORM schema inspection and the installation/upgrade rehearsal gate.
- Disposable PostgreSQL reported `empty` before migration, `current` afterward and `incompatible` after the fixture recorded an unknown migration. The PostgreSQL container and anonymous data volume were removed. Shell fixtures verified refusal without owner approval, existing resources, failure to verify an upgrade backup, incompatible schema, and rollback only after compatible schema verification.
- GHCR publication and the real VPS are unverified. The release rehearsal keeps ingress closed; published-site continuity during a real upgrade, the operator-supplied Caddy/Postfix configuration and the F-061 backup integration remain open.
