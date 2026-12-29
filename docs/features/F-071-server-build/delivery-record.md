# F-071 — Delivery record

[Plan](plan.md) · [Checklist](tasks.md)

[Issue #202](https://github.com/yildizib/codomain/issues/202) · Beads `codomain-9xb`

## Delivered

- `deployment/production/build.sh COMMIT` builds the Web, API, MCP, Worker and scanner images.
- `CODOMAIN_RELEASE` replaces the five Codomain image settings. Compose uses `pull_policy: never` for them. The Postfix image keeps its own pinned digest.
- `deploy.sh` checks the image labels of the candidate and active releases before it changes anything. `restore-cutover.sh` checks the restored release the same way before it stops the previous one.
- The owner decided on 2026-12-29 not to publish images. The product, architecture and plan lines that required GHCR now describe the server build.
- Recovery points record the commit. `CODOMAIN_BACKUP_RELEASE` replaces the internal Worker image override that a cutover uses for its backup.
- The image publishing workflow is removed. Nothing was ever published with it.
- The gate test for a failed backup before an upgrade used an invalid project name, so it passed without testing anything. It now runs, and the existing protection holds.

## Evidence

All runs were on 2026-12-29 in Docker on the owner's Mac (`arm64`).

- The build, deployment, backup and restore gate tests pass. Six mistakes put into the scripts on purpose were each caught: rebuilding a finished image, building local changes, recording a wrong commit, accepting a missing image, accepting any image name and upgrading without a backup.
- Install, upgrade and the return to the previous release after a failed health check pass with real containers. So does the full backup and restore rehearsal. Both use test images in place of the tagged release images.
- `build.sh` built `f2e91e3`, and a second run built nothing. The scripted MCP client completed the T13.01 journey on those images and all five browser checks passed.

## Cost of a build

One cold build of the Worker image, limited to two processors. The other application images share almost all of its layers. Memory includes the file cache, and no build ran out of memory.

| Memory limit | Time  | Peak memory |
| ------------ | ----- | ----------- |
| 4 GB         | 520 s | 1.5 GB      |
| 2 GB         | 408 s | 1.8 GB      |

Other work on the machine and downloads affected the times. Each application image is 2.77 GB, mostly shared between the four; the scanner image is 65 MB.

## Not covered

- No build ran on a real server or on `amd64`, and no build ran beside a loaded production stack. Leave about 2 GB of free memory for a build until #162 measures it.
- Rebuilding on a clean server needs Docker Hub, the npm registry and the Alpine mirrors. The Alpine packages are pinned by version, and a mirror can remove an old version. F-067 measures the recovery time.
- Old releases and the build cache are removed by hand.
