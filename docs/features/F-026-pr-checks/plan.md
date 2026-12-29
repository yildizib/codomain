# F-026 · T02.01 — First PR checks

[Main register](../../tasks.md#phase-02--engineering-standards-and-quality) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #86](https://github.com/yildizib/codomain/issues/86) · `codomain-w0g`

Maintainers need every pull request to `develop` checked automatically before application code starts in Phase 03. Phase 02 is delivered with [F-027](../F-027-engineering-gates/plan.md) in one PR.

| Criterion    | Required outcome                                                                                                                                                                                                                                        | Evidence owner, environment and stage                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| K1 — T02.01a | Every PR to `develop` runs a documentation build, link, anchor and whitespace checks (job `Documentation checks`) and a secret scan (job `PR secret scan`) on GitHub-hosted runners, with read-only permissions and pinned, checksum-verified tools.    | Developer locally; Reviewer on the fixed candidate; both jobs pass in CI on the same commit. |
| K2 — T02.01a | The link checker reports each broken relative link, wrong-case path and missing anchor as `file:line` and fails the run. Headings inside code fences or HTML comments are not anchors. A malformed link is reported, not a crash.                       | Developer tests; Tester repeats them independently with own cases.                           |
| K3 — T02.01b | A broken link fails `Documentation checks` in a real run, and the delivery candidate passes. The secret scan fails on a synthetic secret in a local temporary repository.                                                                               | Tester locally; Developer runs the disposable PR after Tester pre-approval.                  |
| K4 — T02.01b | The quality profile lists the checks that are required now, the application checks that are not applicable because they have no inputs yet, and where runs and skipped checks are recorded. A missing or skipped required check never counts as a pass. | Reviewer and Tester on the fixed candidate.                                                  |

Out of scope: application code, F-028 tooling, branch protection, checks on PRs to `main` and production.

## Decisions

- **Owner, 2026-12-15.** The link checker may be a dependency-free `.mjs` script, as an exception to the strict TypeScript rule for this script only. Its own tests run in CI. Changed-line coverage is not applicable to it.
- **Owner, 2026-12-15.** When the local quality checks pass, the PR may be merged and the issue closed. The owner did not enable branch protection on `develop`; it stays unprotected until the owner decides otherwise.
- **PO, 2026-12-15.** Without branch protection GitHub does not block a merge, so the PO accepts a candidate only when both jobs passed on the same commit.
- **PO, 2026-12-15.** The failing run uses a disposable branch and PR cut from the frozen candidate and closed unmerged, so the candidate commit does not change. No secret-like value is pushed to GitHub.
- **PO, 2026-12-15.** Decision references and task dependencies remain local checks. Moving them to CI is a separate candidate.
- **Architect, 2026-12-15.** The workflow design is sound and changes no module, contract or ADR. A PR runs its own copy of the workflow and checker, so a Reviewer must inspect every change to them.

## Known limits

The checker does not read reference-style link definitions, HTML `href` or `src` attributes, or the outer link of a linked image. It is stricter than GitHub in some cases: anchors are case-sensitive, links to directories are reported as missing, and a heading that ends with an underscore loses it. Pandoc proves that each file can be rendered; it does not reject malformed Markdown.
