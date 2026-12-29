# F-031 · T03.04 — Verification and cleanup harness

[Issue #96](https://github.com/yildizib/codomain/issues/96) · `codomain-e7g` · [Checklist](tasks.md) · [Evidence](delivery-record.md)

Consolidate the repeated setup and teardown of disposable verification runs. This is repository tooling under `scripts/`; application packages do not import it. Follow [G05](../../../AGENTS.md) and the [quality profile](../../quality-profile.md#environments-and-evidence).

Complete this work against the current workspace layout. T03.08 reuses the same PostgreSQL/Redis fixture after the [D26](../../architecture/adr/0005-domain-first-modules.md) migration.

| Criterion | Required evidence                                                                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1        | Each run has an isolated scratch directory, process group and unique Compose project. Image, network and volume removal is limited to run-owned resources. |
| K2        | Retain private verification evidence outside scratch. Success, failure and normal cancellation preserve the command's outcome and remove owned resources.  |
| K3        | Explicit recovery of an abandoned run refuses an active owner and leaves shared images, unrelated paths and persistent development volumes untouched.      |
| K4        | Use the harness for the PostgreSQL/Redis CI fixture. Verify local and CI outcomes on the fixed candidate.                                                  |
