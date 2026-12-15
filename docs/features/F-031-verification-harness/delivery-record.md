# F-031 · T03.04 — Delivery

## Current handoff note

2026-12-15 · [Issue #96](https://github.com/yildizib/codomain/issues/96), updated base `10681f6a54e3aba638e654868c70567774d54571`. Run-owned verification is wired into the PostgreSQL/Redis fixture. Local verification and fixed-candidate CI passed.

## Running checks and recovering interruptions

```sh
node scripts/verification-run.ts --docker -- bash scripts/verify-reliable-jobs.sh
node scripts/verification-run.ts --recover codomain-check-<run-id>
```

Use `--` without `--docker` for a foreground command that needs only private temporary paths and a process group. Docker runs must put containers, networks and disposable volumes under the generated `COMPOSE_PROJECT_NAME`; build test images with its corresponding name and `org.codomain.verification.run` label. Do not attach user or development assets to the disposable Compose project.

Run ownership and exit receipts are kept under `~/.local/state/codomain/verification` or `CODOMAIN_VERIFICATION_STATE`. The harness does not copy arbitrary command output into receipts. CI retains displayed diagnostics in the job log. Recovery refuses any live owner or process group and requires the same Docker daemon. It does not signal an orphan by a persisted PID; investigate and stop it separately only after identifying it as run-owned.

## Local evidence

- Success and failure preserve the command exit and remove scratch while retaining receipts and unrelated files.
- `SIGTERM` reaches the detached command group and preserves cancellation exit `143`. `SIGKILL` leaves a recoverable ownership record; explicit recovery removes the abandoned scratch.
- Real local Docker probes for failure, cancellation and interrupted recovery removed exactly the tagged networks and volumes. A separately labeled control volume and an unrelated file remained intact during all three checks.
- A cancellation during the initial Docker build returned `143` and left cleanup pending after `kill EPERM`. On resumption, the recorded owner and process group were absent and the Docker daemon and image label matched. Explicit recovery completed and verified removal of run `codomain-check-c8f9f422ac714b4f805e8d26dee84d6c` resources, retaining the original exit receipt.
- Full PostgreSQL/Redis run `codomain-check-5378c2c3e0ec45b9a945f196fea13899` passed transactional rollback, interrupted dispatch, durable acknowledgement, uncertain-effect handling and ordinary Redis restart. Exit `0`; cleanup verified. This is the pre-D26 migration baseline for T03.08.
- Formatting, lint, type checking, dependency boundaries, independent builds and all 47 tests passed. The changed application production coverage gate has no executable lines in this delivery; the new repository harness is exercised directly by the process and Docker checks above.

## Final acceptance

2026-12-15 · [PR #100](https://github.com/yildizib/codomain/pull/100) merged into `develop` as `000a84d14f8497dae7a1a34e6948c5a78eda6d2f`. The reviewed head `e18be7222406625b5ffd96a3677ff845481f3f91` passed all four [CI jobs](https://github.com/yildizib/codomain/actions/runs/49529633003). The merge tree matched the reviewed head. The issue and Beads records were closed, local `develop` was fast-forwarded and both delivery branches were removed.
