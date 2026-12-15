# F-031 · T03.04 — Delivery

## Current handoff note

2026-12-15 · [Issue #96](https://github.com/yildizib/codomain/issues/96), base `b3b8649adb71c91f3d845a62337a047979d40087`. Run-owned verification is wired into the PostgreSQL/Redis fixture. Failure, cancellation and interrupted recovery passed locally; fixed-candidate CI is pending.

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

## Final acceptance

Pending.
