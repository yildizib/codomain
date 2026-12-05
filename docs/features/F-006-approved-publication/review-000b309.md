# F-006/T6 final targeted review — issue #28

Candidate: 000b3097163747406a0661f40239a2f5ae84e71d; base f7deddb17e47da7139d7cc3ce1fb73407a144613; previous candidate 843cd95e81ee9349009aefb94b5423f4b2dec1ef. Branch and HEAD matched. Source was read-only; no tests were run by Reviewer. Verdict: **no blocking code review findings**. Acceptance remains the Product Owner's decision; external K4 remains open.

## Prior findings and revision delta

The earlier operation ID resolution, transaction history, browser framing/session scope and changed-artifact preservation findings remain resolved as documented in the prior review. The latest delta locks the same-owner approval before the decision write and rechecks the same session hash, owner and wall-clock expiry along with the approval deadline. The named PostgreSQL test checks an expired session leaves the approval Pending with only the Pending history entry. The exact candidate passes the normal test command.

A nonblocking test limitation: the lock-wait test relies on a timed wait and does not explicitly synchronize on the decision reaching its blocked approval-row lock. Its final assertions prove rejection and unchanged state, but do not deterministically establish that particular wait occurred on every run. Improving synchronization would strengthen the regression test.

## Architect assessment

The Product Owner relayed the exact-candidate assessment: “Architect exact 000b3097163747406a0661f40239a2f5ae84e71d: COMPATIBLE, no blocking architecture deviations. decidePublication acquires owner account, same session and same-owner approval locks before guarded write. UPDATE rechecks Pending, approval deadline and same session hash/owner/deadline against wall clock; only returned row appends transition in same transaction. PostgreSQL test verifies expiry case with Pending and Pending-only audit. publication.ts owns transaction/audit, WebController transport/rendering, no ADR change. Actual Codex/browser operator and public deployment remain acceptance evidence.” Assessment follows the corrected F-006 plan and ADRs 0002–0004, 0006–0008.

## Evidence and limitations

Developer evidence `/private/tmp/codomain-f006-000b309-evidence.txt`: build, lint including unused checks, format PASS. `npm test` named output `/private/tmp/codomain-f006-000b309-npm-test.txt`: `approval binds targets and artifact and applies exactly once` PASS, 12 passed, 0 failed, one optional real ClamAV skipped. Base-to-candidate changed executable production line coverage is 523/571 = 91.59%, above the unrounded 80% threshold, with details in `/private/tmp/codomain-f006-000b309-coverage.txt`. The dedicated local PostgreSQL/Caddy TLS fixture passed `/private/tmp/codomain-f006-000b309-tls.txt`; it is not production deployment, external DNS/CA, separate-host ingress or preview/public HTTPS hash comparison. No candidate-diff documentation links require verification.

Independent Tester evaluates the real user flow and the PO determines acceptance. Session cookie rename requires existing browser users to sign in again. Worktree released.
