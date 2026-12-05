# T-005/T3b independent review

**Candidate:** `584c065a520d7ccb1ffd3fa59b3966721e3c7176`; base `f7deddb17e47da7139d7cc3ce1fb73407a144613`. Branch and HEAD matched assignment; planning and delivery documents in worktree had unrelated uncommitted changes. Reviewed immutable three-file commit diff, current T-005 plan/tasks and ADR-0005. No tests or source edits performed.

**Outcome:** No confirmed blocking findings for the limited staged byte-integrity verifier, subject to the documented operator-exclusive, immutable staging directory. This is not acceptance of full K3/K4 or offsite recovery.

## Review

Manifest parsing constrains roles, paths, size and digest, rejects duplicates and requires exactly one nonempty dump. Traversal requires the four role roots, rejects non-regular entries, detects unexpected and missing files and streams each file to compare byte count and SHA-256. The CLI uses local reads, hashing and console output; no network, restore or filesystem write path is present. Contract describes the operator boundary and limits accurately. No changed documentation links need resolution. No authentication, authorization or SQL access is introduced. No unrelated architectural changes identified.

## Architect assessment

The Architect reported **COMPATIBLE/PASS** for the exact candidate and its immutable diff against ADR-0005 and the plan. Rationale: existing Node/TypeScript build; procedural CLI introduces no service, dependency, provider, deployed policy or schema; the four-role inventory and streamed byte/hash checks fit the operator-controlled immutable staging boundary. ADR-0005 remains sufficient. Independent testing should include nonempty nested content and HTTPS payloads. Database reference validation, authentication and offsite restore evidence remain open.

## Verification evidence and limits

The delivery record attributes to the Developer, on this candidate: build, lint including unused checks and format checks passed; `node --test test/verify-backup.test.js` passed 14 cases; `npm test` passed 24 tests with optional ClamAV skipped; targeted c8 covered 127/127 executable lines (100%, above 80%) and 84.74% branches. These are reported results; original command output and coverage artifacts were not supplied for independent inspection. The new feature is not a regression fix; the specific regression-output requirement does not apply. Source tests exercise intact data, same-size corruption, missing and extra files, invalid role/path/digest/version, duplicates, empty dump, symlink, missing root and malformed JSON. Independent Tester should verify nonempty payloads in all four roles and nested paths as well as size mismatch and preservation of staged files.

Full recovery remains open: independent credentials, clean-host offsite restore, database-reference validation, traffic guard and live/pending-work recovery require later tasks. Reviewer has stopped using the shared worktree.
