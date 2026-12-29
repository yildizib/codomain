# F-022 · T00.01 — Review the task register with the owner

**Phase 00 · M1 — Product definition · Owner-approved scope and order**

The product owner needs an ordered V1 work register that shows what must ship, what remains outside V1, and what each main task depends on. Customers and operators rely on the register covering the already approved workflows and failure outcomes.

Review the [task register](../../tasks.md#phase-00--product-discovery-and-requirements) against the [roadmap](../../plan.md#4-delivery-phases), [V1 product specification](../../product.md), [architecture](../../architecture.md) and [quality profile](../../quality-profile.md). Preserve the approved product baseline and stable task identities. Route conflicts to the owner before treating them as decisions. Implementation, the broader baseline reconciliation, CI configuration and release are outside this planning round.

| Criterion | Required outcome                                                                                                                                                        | Evidence owner, environment and stage                                                                                                       |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| K1        | Trace the six V1 acceptance scenarios and the release gates to owning tasks. Confirm V2 exclusions remain outside V1 and record any omission or conflict.               | PO, repository documents, coverage review; owner confirms scope and exclusions before acceptance.                                           |
| K2        | Confirm task boundaries, priority, mandatory status, prerequisites and safe parallel work. Keep unresolved dependencies explicit; retain T00.02's dependency on T00.01. | Architect advises on boundaries and dependency risks during planning; PO records the owner's decisions in the register before accepting it. |

## Proposed V1 coverage trace

| V1 outcome                                                                               | Main tasks to inspect                                      |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| First publication through each supported client                                          | F-037, F-039–F-041, F-042–F-045, F-049–F-052, F-053, F-064 |
| Fixed previews and publishing the reviewed snapshot while preserving newer work          | F-042, F-046–F-047, F-049–F-050                            |
| Safe rejection, retry and preservation of clean state                                    | F-030, F-042–F-044, F-049                                  |
| Independent storage and traffic limits                                                   | F-043, F-051–F-052                                         |
| Account controls, including assistant revocation, export and attributable support access | F-034–F-035, F-039, F-055–F-057, F-059                     |
| Recovery without resurrecting deleted state or repeating uncertain work                  | F-061–F-063, F-067                                         |

| Release gate                                                                                           | Main tasks to inspect                           |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Establish PR checks and delivery gates                                                                 | F-026–F-027; extend application checks in F-028 |
| Qualify one release candidate and review its evidence                                                  | F-064–F-065                                     |
| Prepare controlled delivery and backup; perform the first deployment with explicit owner authorization | F-060–F-061, F-066                              |
| Demonstrate both recovery paths and measure recovery before the registration decision                  | F-062–F-063, F-067                              |

Review the trace alongside the [detailed V1 scope](../../product.md#2-v1-scope-and-addresses) and [acceptance scenarios](../../product.md#17-v1-acceptance-scenarios). Keep [the V2 candidates](../../plan.md#v2-and-later--candidates-outside-v1) outside V1: custom domains and commerce, advanced analysis, collaboration and additional integrations. Record any gap against its existing owner where possible.

## Decisions and sequencing

1. Record coverage and exclusions (T00.01a).
2. Record task boundaries, priorities, mandatory status and dependencies (T00.01b). After F-028, F-029, F-031 and F-033 can be prepared independently once ownership of shared files and contracts is agreed. F-030 waits for F-029; F-032 waits for F-029 and F-031.
3. Verify and deliver F-022 before releasing T00.02 for baseline reconciliation. Use its existing F-023 records.

The [Phase 12 exception](../../plan.md#phase-12--platform-operations-and-infrastructure) allows F-060 and F-061 to start after Phase 03. F-062 still waits for Phase 09, F-060 and F-061; F-063 waits for Phase 09, F-057 and F-061. Both recovery paths are required to close Phase 12.

**Owner decision, 2026-12-15:** Proceed with the eight work groups in the agreed sequence. The current register items are mandatory for V1. Dependencies and phase order determine priority, with T00.01 first. Within an eligible group, retain the documented independent work and integration prerequisites. Release and deployment authorization remain separate.

| Work group                        | Order and prerequisites                                                                                                             |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1. Register and baseline          | F-022 → F-023.                                                                                                                      |
| 2. Design and checks              | F-024 → F-025 → F-026 → F-027.                                                                                                      |
| 3. Foundation                     | F-028 first; after it start eligible work in F-029, F-031 and F-033. F-030 waits for F-029 and F-032 waits for F-029 and F-031.     |
| 4. Identity, sites and assistants | F-034 first; then F-035 and F-036. When Phase 04 closes, proceed F-037 → F-038 → F-039 → F-040 → F-041.                             |
| 5. Draft, preview and publishing  | F-042 → F-043 → F-044 → F-045 → F-046; then F-047 and F-048. Phase 08 and F-032 gate F-049 → F-050 → F-051 → F-052.                 |
| 6. Dashboard and administration   | F-053–F-055 and F-056–F-059 can proceed in parallel after Phase 09, subject to their dependencies. F-059 waits for F-055 and F-057. |
| 7. Operations and recovery        | Start F-060 and F-061 after Phase 03; retain the separate prerequisites for F-062 and F-063 above.                                  |
| 8. Qualification and release      | After Phases 10–12: F-064 → F-065 → F-066 → F-067. The first production deployment requires explicit owner authorization.           |

**Architect opinion, 2026-12-15:** Keep the existing task identities and dependency boundaries, make the scenario and release evidence trace explicit, and preserve the limited Phase 12 exception. The [existing architecture boundaries](../../architecture.md#2-code-boundaries) are sufficient; no new ADR is recommended. Parallel preparation can reduce lead time after shared ownership is agreed; changes to shared contracts or transaction boundaries still require coordinated integration.

**Documentation verification:** For an eventual fixed candidate, verify inventory, rendered Markdown, relative links and anchors, whitespace, decision references, dependencies and applicable security checks. Production coverage is not applicable if no executable production lines change. Missing required evidence remains open. The CI/CD execution location remains a Phase 02 decision with the owner; the #78 exception does not transfer.
