# F-029 · T03.02 — Delivery

## Current handoff note

2026-12-15 · 2/2 complete. [Issue #92](https://github.com/yildizib/codomain/issues/92) closed after [PR #93](https://github.com/yildizib/codomain/pull/93) merged. Continue with [reliable jobs](../F-030-reliable-jobs/plan.md).

## Local operation

From the repository root, set a local-only password once and keep it outside Git. Reuse the same password for existing PostgreSQL volumes. With the Docker Compose plugin installed:

```sh
export CODOMAIN_DB_PASSWORD='<your local-only password>'
docker compose -p codomain-local -f deployment/local/compose.yml up -d --build
docker compose -p codomain-local -f deployment/local/compose.yml run --rm migrate
```

Use `docker-compose` on hosts that install Compose as a standalone binary. Caddy is published on `127.0.0.1:8080` by default; set `CODOMAIN_HTTP_PORT` to override it. Open `/development/mail/` there to inspect captured mail. The backend network is internal; SMTP has no published port or relay. The scanner uses a native Alpine package on ARM64 and AMD64. A separate `freshclam` service updates the shared signature volume with egress access; the scanner reads the signatures from the private backend and stays unready until it can answer `PING`.

On a host without the Compose build plugin, prebuild both images with `docker build -t codomain-local-workspace:local -f deployment/local/Dockerfile .` and `docker build -t codomain-local-scanner:local deployment/local/clamav`, then use `up -d --no-build` for the `codomain-local` project.

The migration runner initializes TypeORM's migration history and runs pending migrations. No business tables are introduced in this task. Use `--profile tools` with `down` to include tool resources, and omit `--volumes` to retain data. The Worker command is available in that profile; a resident queue consumer arrives in F-030.

## Final acceptance

Accepted candidate `f325f0a218d6b0090fabc64a5916cc32265d0723` and same-tree squash merge `5d84faf5703120a97c3af60f3047916cd303b094`. K1–K3 passed in the local verification below. All four required jobs passed in [run 49521820944](https://github.com/yildizib/codomain/actions/runs/49521820944). Single-agent verification; no independent review claimed.

The local and remote delivery branches were removed; the primary checkout advanced to `origin/develop` fast-forward only. Both disposable image tags and all test-owned containers, networks and volumes were verified absent. Shared registry images and user resources were retained.

## Local evidence

- ARM64 Compose 5.8.1: `up --no-build --wait` passed. Caddy `/health` returned 204 and the proxied Web returned 200. ClamAV 1.4.7 loaded fresh signatures and responded `PONG` from the private network.
- TypeORM initialized migration history in an empty PostgreSQL volume. A second run after restart preserved a TypeORM-created test table. Redis retained a test key across restart and the Worker-owned file volume retained a test file across containers.
- PostgreSQL, Redis and SMTP had no host port binding and only the internal backend network. Mailpit captured a synthetic recipient at `example.invalid` without an outbound route.
- Test-owned containers, networks and volumes were removed and their absence verified. Shared registry images were retained. The local stack is separate from production.
