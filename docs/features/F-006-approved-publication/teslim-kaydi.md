# Delivery record · F-006

**Item:** Approved publication · **Phase:** 1 · **Status:** Accepted for develop integration. External acceptance pending · [Issue #28](https://github.com/yildizib/codomain/issues/28)
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-1) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Open the dashboard from Codex and obtain explicit confirmation from the signed-in owner for the action, target and sealed content. | [Tester](test-000b309.md) · `000b309` · real Codex, Worker and explicit Chrome approval with a synthetic owner session. MCP upload verified separately. | PASS (local scope) |
| K2 | Create the immutable version on approval and commit publication state and history. | [Tester](test-000b309.md) · `000b309` · one version on approval, identical retry, atomic transitions and independent database reads. | PASS (local scope) |
| K3 | Resolve the live hostname through Caddy to the selected durable version. | [Tester](test-000b309.md) · `000b309` · trusted fixture TLS served the real Worker-sealed HTML and CSS. | PASS (local scope) |
| K4 | Compare preview and public HTTPS hashes and reject reuse of approval for changed content. | [Tester](test-000b309.md) and [supplied PEM run](test-000b309-supplied-cert.md) · `000b309` · local preview/manifest/live SHA-256 equality and live-byte preservation passed. Public DNS, public CA and separate-host ingress remain pending. | UNKNOWN (public HTTPS) |

## Current handoff

2026-12-05 · Progress before integration: 8 / 10 leaf tasks complete. The user explicitly authorized merging [PR #29](https://github.com/yildizib/codomain/pull/29) into `develop` and closing [issue #28](https://github.com/yildizib/codomain/issues/28) on the local evidence. The reviewed and tested source candidate is `000b3097163747406a0661f40239a2f5ae84e71d`. The PR includes a documentation-only delivery record commit. The Developer will verify source identity, merge and ownership before cleanup. Detailed local operational notes and logs are retained separately from the worktrees.

2026-12-05 · The independent local retest used the real ClamAV Worker to seal HTML and CSS, and the product MCP approval/apply workflow created a live publication through Caddy. Preview, manifest and live HTML/CSS SHA-256 values matched. Codex’s embedded browser rendered the live publication and observed its CSS with normal certificate validation using the operator-installed mkcert root. The preceding fixture startup had ended with failed Worker operations; the retest passed after confirming ClamAV readiness. The public DNS-01 validation returned NXDOMAIN. Public CA and external ingress evidence remain open in F-006/T10.

2026-12-05 · Progress after integration: 9 / 10 leaf tasks complete. PR #29 merged into `develop` at `a2b3e8fd7945c33e760db33eb9f9d6d88ac12c55`. The merge tree matches PR head `90204645864798e81bc4689abb94ad9bc75a249a`. Issue #28 is closed. The publication and routing worktrees and their local and remote branches were removed after archiving. [Closure and cleanup record](https://github.com/yildizib/codomain/issues/28#issuecomment-7433372445).

## Developer evidence

For `a4113ccd03bff660d7c5a50a7faae7774223d1b8`, T4 reported `npm run build`, `npm run lint`, and `npm run format:check` PASS. `npm test` produced 12 passes and one optional ClamAV skip. The focused registration, publication and live tests exercised 428 of 468 changed executable lines (91.45%) according to c8. `PUBLICATION_TEST_CADDY=1 node --test test/publication.test.js` passed over PostgreSQL-backed Caddy HTTPS using a trusted fixture certificate and dedicated test configuration. The transport tests covered the dashboard decision and MCP request/apply. Preview/live hash comparison, public HTTPS and external deployment remain pending independent evidence.

For `843cd95e81ee9349009aefb94b5423f4b2dec1ef`, T4 reported build, lint including unused checks, and format PASS. The named `npm test` output had 12 passes and an optional ClamAV skip. Five focused tests exercised 518 of 566 changed executable lines (91.52%). The PostgreSQL/Caddy fixture run verified unchanged live SHA-256 after rejecting an application for a different artifact. The corrected flow uses the MCP upload operation ID, records atomic approval and publication transitions, and checks expiry at the final write. The Developer exercised expired decisions and applications. Lock-wait expiry has no dedicated test in this run. Preview/live byte equality and external HTTPS evidence remain open.

For `000b3097163747406a0661f40239a2f5ae84e71d`, T4 reported build, lint including unused checks, and format PASS. The named `npm test` output had 12 passes and an optional ClamAV skip. Five focused tests exercised 523 of 571 changed executable lines (91.59%). The PostgreSQL decision test verified that expiry during a lock wait prevented recording a decision or new history. The trusted Caddy fixture run again verified that a changed artifact could not alter the existing HTTPS response hash.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | [Compatible on `000b309`](review-000b309.md). Publication service owns transaction and audit rules, while WebController handles HTTP and rendering. Existing ADRs cover both responsibilities. |
| Accepted commit and criterion results | `000b3097163747406a0661f40239a2f5ae84e71d` accepted for `develop` integration. K1–K3 and the local K4 cases passed. Public K4 remains UNKNOWN in T10. |
| Independent Tester and Reviewer reports | [Tester](test-000b309.md) and [Reviewer](review-000b309.md) for the same candidate. |
| Repository CI | The candidate has no tracked application workflow, the `develop` branch exposes no required checks, and PR #29 showed no checks. GitHub reports Pages workflows. T8 is inapplicable for this local integration. |
| Product Owner decision, rationale and closure | User authorized integration and issue closure on local verification. The phase and release gates still require public HTTPS evidence. Existing dashboard sessions require signing in again after the cookie name change. |

## F-006/T28 public pilot acceptance

2026-12-13 · The Product Owner accepted the authorized synthetic public pilot for [#72](https://github.com/yildizib/codomain/issues/72). The accepted application commit is `73940d183da27fe98868efc9fec2f04465bf56aa` and its Linux/amd64 OCI manifest is `sha256:eed1fd7db96826c7b2795b2dddb733643dc7e70836acf9c116635e36f1501b19`. The candidate received Reviewer PASS, an aligned Architect assessment, a locked build, independent K5–K8 local acceptance and QA PASS. Application CI was inapplicable under the checked requirements.

The independent external test passed K4 and K9. It verified publicly trusted HTTPS, pilot access and mail isolation, protected preview authorization, required owner approval, and matching sealed HTML/CSS across preview and publication. Applying the original approval to a changed artifact was rejected and live content stayed unchanged. K5–K8 retain their same-candidate local acceptance, including the controlled custom-domain and customer-certificate fixture. Clean-VPS recovery and general enrollment remain separate work.

The accepted code was merged to `develop` by [PR #73](https://github.com/yildizib/codomain/pull/73) as merge commit `d615871e2cda37858cc18efdcb946c68c8bdfe8f`.
