# F-006/T6 replacement review — issue #28

Candidate 843cd95e81ee9349009aefb94b5423f4b2dec1ef, base f7deddb17e47da7139d7cc3ce1fb73407a144613, preceding review candidate a4113ccd03bff660d7c5a50a7faae7774223d1b8. Assigned branch and HEAD matched; source was read-only. Verdict: **blocked by one K1 session-expiry correctness issue**. External K4 remains independently open.

## Blocking finding

**K1 — session expiry is not rechecked at the decision write.** `src/publication.ts:96–103` validates and locks the session, then updates the approval while checking approval expiry alone. If the approval write waits until after the session expires, an expired session can still record the decision. Revalidate the same owner and session against wall-clock time at the protected transition, with a meaningful lock-wait regression test. Other session/account state is locked; MCP credentials have no TTL.

## Earlier findings

- MCP resolves the finalized operation ID to a Ready artifact under account/site ownership; not-ready and foreign cases are tested. The real Codex-to-Worker journey remains independent acceptance evidence.
- Approval lifecycle and publication previous/new state are recorded transactionally; transition evidence is tested.
- The dashboard approval response denies framing and uses a Secure, host-prefixed session cookie. The rename requires existing browser sessions to sign in again. The session expiry issue above remains.
- A changed operation/artifact cannot consume the earlier approval, and tests verify the existing current version remains selected. The dedicated local TLS fixture also reports unchanged live response SHA-256. Public preview/live HTTPS hash comparison remains open.

## Architect assessment

The Product Owner relayed this exact-candidate assessment: “Architect exact 843cd95e81ee9349009aefb94b5423f4b2dec1ef confirms narrow K1 blocker: revalidate same session and owner against wall clock at decision write along with approval expiry. MCP credentials have no TTL, existing locked validity/revocation boundaries suffice. Other a4113cc deviations resolved. Current WebController kept, transaction/history centralized in publication service, no ADR change. Session cookie rename requires existing browsers to sign in again.” This assessment applies the corrected F-006 plan and ADRs 0002–0004 and 0006–0008.

## Verification and scope

Developer evidence `/private/tmp/codomain-f006-843cd95-evidence.txt` records build, lint including unused checks, and format PASS. Exact candidate `npm test` named output `/private/tmp/codomain-f006-843cd95-npm-test.txt` reports `approval binds targets and artifact and applies exactly once`, `registration, consent evidence, verification and both statuses`, and `live listener serves only the selected online hostname and sealed manifest` PASS; total 12 PASS, 0 FAIL, optional real ClamAV SKIP. Changed executable production lines: 518/566 = 91.52%, above the unrounded 80% threshold; supporting output `/private/tmp/codomain-f006-843cd95-coverage.txt`. Dedicated Caddy TLS fixture test passed `/private/tmp/codomain-f006-843cd95-tls.txt`; it is not the deployment configuration or evidence of public DNS, public CA, preview/live hash equality or separate-host ingress. No candidate-diff documentation links require verification.

Reviewed changed auth, ownership, SQL parameters, response handling and transaction boundaries. No additional confirmed cross-account access, SQL injection, or sensitive-data disclosure was identified. No tests or source edits were performed in this review. Tester independently evaluates the corrected revision and the PO decides acceptance. Worktree released; fresh exact-commit review and Architect assessment are needed after the fix.
