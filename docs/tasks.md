# Codomain V1 task register

The owner approved the V1 work order on 2026-12-15. All listed work items are mandatory for V1; release authorization and other explicit prerequisites still apply. Prioritize eligible work by the phase and row order below, subject to the recorded dependencies and parallel-work exceptions. Product implementation remains blocked until T00.01 is delivered and the required upstream work is complete.

F-022–F-067 retain the original task sequence; F-001–F-021 are archived. Work records are linked when their parent starts. Move started work's deferred leaf details into its checklist, keeping IDs and descriptions unchanged; the parent row remains the central status.

## How to use this register

Track status only on each visible parent row. Deferred leaf descriptions and stable IDs are preserved in the structured comment at the end of this file; they are not independent status rows. T00.01 was delivered in PR #81, T00.02 in PR #83, and T01.01 and T01.02 in PR #85.

"Start after" replaces the phase prerequisite for starting a row; "Accept after" adds an acceptance condition. A row without "Start after" keeps its phase prerequisite and its "After" conditions. A phase closes only when its tasks are accepted and its prerequisite phases are closed.

## Task records

## M1 — Product definition

### Phase 00 — Product discovery and requirements

Prerequisites: none. Source: [product decisions](product.md).

- [x] **F-022 · T00.01 — Review the task register with the owner.** **Completed** · First priority · Mandatory · [#80](https://github.com/yildizib/codomain/issues/80) · [PR #81](https://github.com/yildizib/codomain/pull/81) · [Plan](features/F-022-review-task-register/plan.md) · [Checklist](features/F-022-review-task-register/tasks.md) · [Delivery record](features/F-022-review-task-register/delivery-record.md)
- [x] **F-023 · T00.02 — Reconcile the approved baseline.** **Completed** · Next after T00.01 · Mandatory · [#82](https://github.com/yildizib/codomain/issues/82) · [PR #83](https://github.com/yildizib/codomain/pull/83) · `codomain-jqs` · [Plan](features/F-023-reconcile-baseline/plan.md) · [Checklist](features/F-023-reconcile-baseline/tasks.md) · [Delivery record](features/F-023-reconcile-baseline/delivery-record.md)

### Phase 01 — System architecture and technical design

Prerequisite: phase 00. Source: [architecture](architecture.md).

- [x] **F-024 · T01.01 — Validate ownership and public contracts.** **Completed** · Mandatory · [#84](https://github.com/yildizib/codomain/issues/84) · [PR #85](https://github.com/yildizib/codomain/pull/85) · [Plan](features/F-024-ownership-and-contracts/plan.md) · [Checklist](features/F-024-ownership-and-contracts/tasks.md) · [Delivery record](features/F-024-ownership-and-contracts/delivery-record.md)
- [x] **F-025 · T01.02 — Trace failure and recovery paths.** **Completed** · After T01.01 · Mandatory · [#84](https://github.com/yildizib/codomain/issues/84) · [PR #85](https://github.com/yildizib/codomain/pull/85) · [Plan](features/F-025-failure-and-recovery/plan.md) · [Checklist](features/F-025-failure-and-recovery/tasks.md) · [Delivery record](features/F-025-failure-and-recovery/delivery-record.md)

### Phase 02 — Engineering standards and quality

Prerequisite: phase 01. Sources: [quality](quality-profile.md), Engineering Skills Lab workflow.

- [x] **F-026 · T02.01 — Establish the first PR checks with the owner (K19).** **Completed** · Mandatory · [#86](https://github.com/yildizib/codomain/issues/86) · [PR #87](https://github.com/yildizib/codomain/pull/87) · [Plan](features/F-026-pr-checks/plan.md) · [Checklist](features/F-026-pr-checks/tasks.md) · [Delivery record](features/F-026-pr-checks/delivery-record.md)
- [x] **F-027 · T02.02 — Approve engineering and delivery gates.** **Completed** · Start after T01.02 · Accept after T02.01 · Mandatory · [#86](https://github.com/yildizib/codomain/issues/86) · [PR #89](https://github.com/yildizib/codomain/pull/89) · [Plan](features/F-027-engineering-gates/plan.md) · [Checklist](features/F-027-engineering-gates/tasks.md) · [Delivery record](features/F-027-engineering-gates/delivery-record.md)

## M2 — Foundation

### Phase 03 — Project foundation

Prerequisite: phase 02. Sources: [runtime topology](architecture.md#1-runtime-topology), [quality](quality-profile.md).

- [x] **F-028 · T03.01 — Bootstrap independently buildable applications.** **Completed** · Mandatory · [#90](https://github.com/yildizib/codomain/issues/90) · [PR #91](https://github.com/yildizib/codomain/pull/91) · [Plan](features/F-028-bootstrap/plan.md) · [Checklist](features/F-028-bootstrap/tasks.md) · [Delivery record](features/F-028-bootstrap/delivery-record.md)
- [x] **F-029 · T03.02 — Bring up isolated local infrastructure.** **Completed** · After T03.01 · [#92](https://github.com/yildizib/codomain/issues/92) · [PR #93](https://github.com/yildizib/codomain/pull/93) · [Plan](features/F-029-local-infrastructure/plan.md) · [Checklist](features/F-029-local-infrastructure/tasks.md) · [Delivery record](features/F-029-local-infrastructure/delivery-record.md)
- [x] **F-030 · T03.03 — Establish reliable job execution.** **Completed** · After T03.02 · [#94](https://github.com/yildizib/codomain/issues/94) · [PR #95](https://github.com/yildizib/codomain/pull/95) · [Plan](features/F-030-reliable-jobs/plan.md) · [Checklist](features/F-030-reliable-jobs/tasks.md) · [Delivery record](features/F-030-reliable-jobs/delivery-record.md)
- [x] **F-031 · T03.04 — Build the verification and cleanup harness.** **Completed** · After T03.01 · [#96](https://github.com/yildizib/codomain/issues/96) · [PR #100](https://github.com/yildizib/codomain/pull/100) · [Plan](features/F-031-verification-harness/plan.md) · [Checklist](features/F-031-verification-harness/tasks.md) · [Delivery record](features/F-031-verification-harness/delivery-record.md)
- [x] **F-032 · T03.05 — Measure delivery feasibility.** **Completed** · After T03.02, T03.04 · [#102](https://github.com/yildizib/codomain/issues/102) · [PR #103](https://github.com/yildizib/codomain/pull/103) · `codomain-3cx` · [Plan](features/F-032-delivery-feasibility/plan.md) · [Checklist](features/F-032-delivery-feasibility/tasks.md) · [Delivery record](features/F-032-delivery-feasibility/delivery-record.md)
- [x] **F-033 · T03.06 — Establish shared interface conventions.** **Completed** · After T03.01 · [#104](https://github.com/yildizib/codomain/issues/104) · [PR #106](https://github.com/yildizib/codomain/pull/106) · [PR #107](https://github.com/yildizib/codomain/pull/107) · `codomain-n15` · [Plan](features/F-033-shared-interface-conventions/plan.md) · [Checklist](features/F-033-shared-interface-conventions/tasks.md) · [Delivery record](features/F-033-shared-interface-conventions/delivery-record.md)
- [x] **F-068 · T03.07 — Record the domain-first architecture decision.** **Completed** · [#97](https://github.com/yildizib/codomain/issues/97) · [PR #98](https://github.com/yildizib/codomain/pull/98) · `codomain-3ie` · [Plan](features/F-068-domain-first-architecture/plan.md) · [Checklist](features/F-068-domain-first-architecture/tasks.md) · [Delivery record](features/F-068-domain-first-architecture/delivery-record.md)
- [x] **F-069 · T03.08 — Adopt capability modules and enforce boundaries.** **Completed** · After T03.04 and T03.07; before the first new product capability · [D26](architecture/adr/0005-domain-first-modules.md) · [#99](https://github.com/yildizib/codomain/issues/99) · [PR #101](https://github.com/yildizib/codomain/pull/101) · `codomain-w4e` · [Plan](features/F-069-capability-module-boundaries/plan.md) · [Checklist](features/F-069-capability-module-boundaries/tasks.md) · [Delivery record](features/F-069-capability-module-boundaries/delivery-record.md)

### Phase 04 — Identity and authentication

Prerequisite: phase 03. Source: [account access](product.md#3-account-access-and-security).

- [x] **F-034 · T04.01 — Deliver the password identity reference journey.** **Complete** · After phase 02, T03.02, T03.03, T03.04, T03.06, T03.08 · [#109](https://github.com/yildizib/codomain/issues/109) · `codomain-ww7` · [Plan](features/F-034-password-identity/plan.md) · [Checklist](features/F-034-password-identity/tasks.md) · [Delivery record](features/F-034-password-identity/delivery-record.md)
- [x] **F-035 · T04.02 — Complete customer access controls.** **Complete** · After T04.01 · [#111](https://github.com/yildizib/codomain/issues/111) · [PR #113](https://github.com/yildizib/codomain/pull/113) · `codomain-5lr` · [Plan](features/F-035-customer-access-controls/plan.md) · [Checklist](features/F-035-customer-access-controls/tasks.md) · [Delivery record](features/F-035-customer-access-controls/delivery-record.md)
- [x] **F-036 · T04.03 — Bootstrap local administration.** **Complete** · After T04.01 · [#115](https://github.com/yildizib/codomain/issues/115) · [PR #116](https://github.com/yildizib/codomain/pull/116) · `codomain-ouf` · [Plan](features/F-036-local-administration/plan.md) · [Checklist](features/F-036-local-administration/tasks.md) · [Delivery record](features/F-036-local-administration/delivery-record.md)

## M3 — Connected platform

### Phase 05 — Sites and platform domains

Prerequisite: phase 04. Source: [site lifecycle](product.md#4-sites-names-and-addresses).

- [x] **F-037 · T05.01 — Allocate sites and addresses atomically.** **Complete** · After T04.01 · [#117](https://github.com/yildizib/codomain/issues/117) · [PR #119](https://github.com/yildizib/codomain/pull/119) · `codomain-9xq` · [Plan](features/F-037-atomic-site-allocation/plan.md) · [Checklist](features/F-037-atomic-site-allocation/tasks.md) · [Delivery record](features/F-037-atomic-site-allocation/delivery-record.md)
- [x] **F-038 · T05.02 — Implement rename, trash and restoration.** **Complete** · After T05.01 · [#120](https://github.com/yildizib/codomain/issues/120) · [PR #122](https://github.com/yildizib/codomain/pull/122) · `codomain-4hh` · [Plan](features/F-038-site-lifecycle/plan.md) · [Checklist](features/F-038-site-lifecycle/tasks.md) · [Delivery record](features/F-038-site-lifecycle/delivery-record.md)

### Phase 06 — AI integration and MCP

Prerequisite: phase 05. Source: [Dashboard and MCP](product.md#11-customer-dashboard-and-mcp).

- [x] **F-039 · T06.01 — Authenticate assistants.** **Complete** · [#124](https://github.com/yildizib/codomain/issues/124) · [PR #125](https://github.com/yildizib/codomain/pull/125) · `codomain-2ez` · [Plan](features/F-039-mcp-assistant-auth/plan.md) · [Checklist](features/F-039-mcp-assistant-auth/tasks.md) · [Delivery record](features/F-039-mcp-assistant-auth/delivery-record.md)
- [x] **F-040 · T06.02 — Expose site tools and operation status.** **Complete** · After T05.01, T05.02, T06.01 · [#126](https://github.com/yildizib/codomain/issues/126) · [PR #129](https://github.com/yildizib/codomain/pull/129) · `codomain-oy5` · [Plan](features/F-040-mcp-site-tools/plan.md) · [Checklist](features/F-040-mcp-site-tools/tasks.md) · [Delivery record](features/F-040-mcp-site-tools/delivery-record.md)
- [x] **F-041 · T06.03 — Verify client setup prompts.** **Complete** · After T06.02 · [#127](https://github.com/yildizib/codomain/issues/127) · [PR #131](https://github.com/yildizib/codomain/pull/131) · `codomain-fsg` · [Plan](features/F-041-mcp-client-prompts/plan.md) · [Checklist](features/F-041-mcp-client-prompts/tasks.md) · [Delivery record](features/F-041-mcp-client-prompts/delivery-record.md)

## M4 — Publishing engine

### Phase 07 — Content and drafts

Prerequisite: phase 06. Source: [editing and uploads](product.md#7-editing-and-upload-integrity).

Scope note: T07.04 delivers the minimal private draft resolver and Caddy route: draft link lookup, revocation and account/site eligibility, exact file and directory index, 404, `no-store` and no indexing, failing closed.

- [x] **F-042 · T07.01 — Protect the shared draft.** **Complete** · After T05.01, T06.01 · [#133](https://github.com/yildizib/codomain/issues/133) · [PR #134](https://github.com/yildizib/codomain/pull/134) · `codomain-405` · [Plan](features/F-042-shared-draft-leases/plan.md) · [Checklist](features/F-042-shared-draft-leases/tasks.md) · [Delivery record](features/F-042-shared-draft-leases/delivery-record.md)
- [x] **F-043 · T07.02 — Admit atomic batches and reserve storage (K15–K16).** **Complete** · After T07.01 · [#135](https://github.com/yildizib/codomain/issues/135) · [PR #137](https://github.com/yildizib/codomain/pull/137) · `codomain-9pq` · [Plan](features/F-043-atomic-upload-admission/plan.md) · [Checklist](features/F-043-atomic-upload-admission/tasks.md) · [Delivery record](features/F-043-atomic-upload-admission/delivery-record.md)
- [x] **F-044 · T07.03 — Verify, scan and commit uploads.** After T07.02 · [#138](https://github.com/yildizib/codomain/issues/138) · `codomain-9dw` · [Plan](features/F-044-verify-and-commit-uploads/plan.md) · [Checklist](features/F-044-verify-and-commit-uploads/tasks.md) · [Delivery record](features/F-044-verify-and-commit-uploads/delivery-record.md)
- [x] **F-045 · T07.04 — Serve and revoke the draft link.** After T07.03, T06.02 · [#142](https://github.com/yildizib/codomain/issues/142) · `codomain-7qd` · [Plan](features/F-045-private-draft-links/plan.md) · [Checklist](features/F-045-private-draft-links/tasks.md) · [Delivery record](features/F-045-private-draft-links/delivery-record.md)

### Phase 08 — Versions and previews

Prerequisite: phase 07. Source: [version history](product.md#6-version-history-and-retention).

Scope note: T08.01 extends the T07.04 resolver to previews. T09.02 later adds live serving, redirects, SPA routing, custom 404s and caching.

- [x] **F-046 · T08.01 — Capture immutable snapshots.** After T07.04 · [#145](https://github.com/yildizib/codomain/issues/145) · `codomain-ejg` · [Plan](features/F-046-immutable-snapshots/plan.md) · [Checklist](features/F-046-immutable-snapshots/tasks.md) · [Delivery record](features/F-046-immutable-snapshots/delivery-record.md)
- [x] **F-047 · T08.02 — Enforce retention and safe resets (K12).** After T08.01 · [#148](https://github.com/yildizib/codomain/issues/148) · `codomain-d32` · [Plan](features/F-047-retention-safe-resets/plan.md) · [Checklist](features/F-047-retention-safe-resets/tasks.md) · [Delivery record](features/F-047-retention-safe-resets/delivery-record.md)
- [x] **F-048 · T08.03 — Analyze static technical SEO.** After T07.03; accept after T08.01 · [#150](https://github.com/yildizib/codomain/issues/150) · `codomain-t4s` · [Plan](features/F-048-static-seo-analysis/plan.md) · [Checklist](features/F-048-static-seo-analysis/tasks.md) · [Delivery record](features/F-048-static-seo-analysis/delivery-record.md)

### Phase 09 — Publication and hosting

Prerequisites: phase 08 and T03.05. Source: [delivery and analytics](product.md#10-serving-analytics-and-search-visibility).

Scope note: T09.03 owns all traffic counting and quota enforcement for live, draft and preview. Before it, nothing is counted; the resolver's eligibility step is where it adds enforcement. No release precedes it.

- [x] **F-049 · T09.01 — Publish and roll back safely (K12).** After T08.02 and T03.05; accept after phase 08 · [#153](https://github.com/yildizib/codomain/issues/153) · `codomain-ctk` · [Plan](features/F-049-safe-publication/plan.md) · [Checklist](features/F-049-safe-publication/tasks.md) · [Delivery record](features/F-049-safe-publication/delivery-record.md)
- [x] **F-050 · T09.02 — Resolve and serve customer content (K13, K17).** After T09.01 · [#156](https://github.com/yildizib/codomain/issues/156) · `codomain-qsi` · [Plan](features/F-050-customer-delivery/plan.md) · [Checklist](features/F-050-customer-delivery/tasks.md) · [Delivery record](features/F-050-customer-delivery/delivery-record.md)
- [x] **F-051 · T09.03 — Enforce measured traffic limits.** **Accepted locally** · [#159](https://github.com/yildizib/codomain/issues/159) · `codomain-voy` · [Plan](features/F-051-measured-traffic/plan.md) · [Checklist](features/F-051-measured-traffic/tasks.md) · [Delivery record](features/F-051-measured-traffic/delivery-record.md)
- [x] **F-052 · T09.04 — Report usage and demonstrate the publishing journey.** **Complete** · [#163](https://github.com/yildizib/codomain/issues/163) · [PR #166](https://github.com/yildizib/codomain/pull/166) · `codomain-cmo` · [Plan](features/F-052-usage-reporting/plan.md) · [Checklist](features/F-052-usage-reporting/tasks.md) · [Delivery record](features/F-052-usage-reporting/delivery-record.md)

## M5 — Complete product

### Phase 10 — Customer Dashboard

Prerequisite: phase 09. Source: [customer controls](product.md#11-customer-dashboard-and-mcp).

- [x] **F-053 · T10.01 — Complete customer navigation and onboarding.** **Complete** · [#167](https://github.com/yildizib/codomain/issues/167) · [PR #168](https://github.com/yildizib/codomain/pull/168) · `codomain-icy` · [Plan](features/F-053-customer-dashboard/plan.md) · [Checklist](features/F-053-customer-dashboard/tasks.md) · [Delivery record](features/F-053-customer-dashboard/delivery-record.md)
- [x] **F-054 · T10.02 — Deliver notifications and activity.** **Complete** · [#169](https://github.com/yildizib/codomain/issues/169) · [PR #170](https://github.com/yildizib/codomain/pull/170) · `codomain-zgo` · [Plan](features/F-054-customer-notifications/plan.md) · [Checklist](features/F-054-customer-notifications/tasks.md) · [Delivery record](features/F-054-customer-notifications/delivery-record.md)
- [x] **F-055 · T10.03 — Deliver privacy and export controls (K18).** **Complete** · [#171](https://github.com/yildizib/codomain/issues/171) · [PR #172](https://github.com/yildizib/codomain/pull/172) · `codomain-1aq` · [Plan](features/F-055-privacy-export-controls/plan.md) · [Checklist](features/F-055-privacy-export-controls/tasks.md) · [Delivery record](features/F-055-privacy-export-controls/delivery-record.md)

### Phase 11 — Super Admin and platform management

Prerequisites: phase 09 and T04.03. Source: [administration](product.md#14-super-admin-and-operations).

- [x] **F-056 · T11.01 — Protect administrator and support access.** **Complete** · [#173](https://github.com/yildizib/codomain/issues/173) · [PR #174](https://github.com/yildizib/codomain/pull/174) · `codomain-dhd` · [Plan](features/F-056-admin-support-access/plan.md) · [Checklist](features/F-056-admin-support-access/tasks.md) · [Delivery record](features/F-056-admin-support-access/delivery-record.md).
- [x] **F-057 · T11.02 — Apply restrictions and operating controls.** **Completed** · [#175](https://github.com/yildizib/codomain/issues/175) · `codomain-51z` · [Plan](features/F-057-operating-controls/plan.md) · [Checklist](features/F-057-operating-controls/tasks.md) · [Delivery record](features/F-057-operating-controls/delivery-record.md).
- [x] **F-058 · T11.03 — Manage email and announcements.** **Complete** · [#177](https://github.com/yildizib/codomain/issues/177) · [PR #178](https://github.com/yildizib/codomain/pull/178) · `codomain-rpg` · [Delivery record](features/F-058-email-and-announcements/delivery-record.md).
- [x] **F-059 · T11.04 — Enforce export restrictions end to end (K18).** **Complete** · [#179](https://github.com/yildizib/codomain/issues/179) · [PR #180](https://github.com/yildizib/codomain/pull/180) · `codomain-yr5` · [Delivery record](features/F-059-export-restrictions/delivery-record.md).

## M6 — Production readiness and release

### Phase 12 — Platform operations and infrastructure

Start after phase 03, in parallel with product work. Only the integration checks below wait for their listed product dependencies (K20). Source: [operations and recovery](architecture.md#9-deployment-and-operations).

- [x] **F-060 · T12.01 — Prepare controlled deployment with the owner (K14).** **Complete** · [#181](https://github.com/yildizib/codomain/issues/181) · [PR #182](https://github.com/yildizib/codomain/pull/182) · `codomain-0mb` · [Delivery record](features/F-060-controlled-deployment/delivery-record.md).
- [x] **F-061 · T12.02 — Protect independent recovery state (K11).** **Complete** · [#183](https://github.com/yildizib/codomain/issues/183) · [PR #184](https://github.com/yildizib/codomain/pull/184) · `codomain-uqm` · [Delivery record](features/F-061-independent-recovery/delivery-record.md).
- [x] **F-062 · T12.03 — Demonstrate full recovery (K11, K14).** **Complete** · [#185](https://github.com/yildizib/codomain/issues/185) · [PR #186](https://github.com/yildizib/codomain/pull/186) · `codomain-z8u` · [Delivery record](features/F-062-full-recovery/delivery-record.md).
- [x] **F-063 · T12.04 — Verify scoped administrator recovery (K20).** **Complete** · [#187](https://github.com/yildizib/codomain/issues/187) · [PR #188](https://github.com/yildizib/codomain/pull/188) · `codomain-22s` · [Delivery record](features/F-063-scoped-recovery/delivery-record.md).

### Phase 13 — Quality assurance and product acceptance

Prerequisites: phases 10, 11 and 12. Source: [acceptance scenarios](product.md#17-v1-acceptance-scenarios).

- [x] **F-070 — Rebuild the panel from the agreed designs.** **Complete** · [#195](https://github.com/yildizib/codomain/issues/195) · [PR #196](https://github.com/yildizib/codomain/pull/196) · `codomain-c9b` · [Plan](features/F-070-panel-redesign/plan.md) · [Delivery record](features/F-070-panel-redesign/delivery-record.md).
- [x] **F-064 · T13.01 — Qualify one release candidate through a scripted MCP client.** **Complete** · [#193](https://github.com/yildizib/codomain/issues/193) · [PR #200](https://github.com/yildizib/codomain/pull/200) · `codomain-onc` · [Plan](features/F-064-client-qualification/plan.md) · [Delivery record](features/F-064-client-qualification/delivery-record.md). Covers connection through rollback with a scripted MCP client, plus an independent browser check, on local images of the merged commit. No images are published; T14.01a covers the images built on the server. The owner dropped per-client templates on 2026-12-29, so the client evidence pending from [F-041](features/F-041-mcp-client-prompts/delivery-record.md) is no longer needed.
- [ ] **F-071 — Build and run the release on the server.** After T13.01. The owner decided on 2026-12-29 that the server builds the images from the Docker files and none are published. Deployment, backup, recovery and the preflight check currently require `ghcr.io` digests; change them to images built from a recorded commit. Keep the previous images for rollback, show how a clean server rebuilds the recorded commit, and remove the image publishing workflow.
- [ ] **F-065 · T13.02 — Review release evidence and blockers.** After T13.01 and F-071.

### Phase 14 — Production release

Prerequisites: phase 13 and explicit owner authorization. Source: [release procedure](plan.md#phase-14--production-release).

- [ ] **Final real-environment acceptance** · [#162](https://github.com/yildizib/codomain/issues/162) · `codomain-fhy`. Collect physical Android, real VPS and real external-service checks here after the local roadmap verification. T14.01 and T14.02 remain the deployment and measured recovery tasks. Track the MCP qualification in T13.01.
- [ ] **F-066 · T14.01 — Perform the first deployment with the owner (K14).**
- [ ] **F-067 · T14.02 — Measure recovery and decide whether to open registration.** After T14.01.

<!-- Deferred leaf details; descriptions preserved from the source register.
F-032 · T03.05a: Exercise real Caddy compression, range responses, concurrent transfers, disconnects and restarts.
F-032 · T03.05b: Record whether actual outgoing bytes can govern the next request immediately. Carry unresolved measurement gaps into T09.03.
F-033 · T03.06a: Generate a typed web client from validated REST contracts and detect contract drift in CI.
F-033 · T03.06b: Prove request correlation, localized errors and authenticated SSE reconnection without leaking secrets.

F-069 · T03.08a: Move existing reliable-job code to the Operations capability. Preserve application builds, shared HTTP startup ownership and the single TypeORM migration chain.

F-069 · T03.08b: Extend build and CI checks to the new layout. Verify allowed interfaces, reject prohibited dependencies and cycles, and rerun the F-031 PostgreSQL/Redis fixture.
F-034 · T04.01a: Implement registration, policy acceptance, language selection, verification, login, logout and password reset through the browser, API and Worker.
F-034 · T04.01b: Test expired and replaced links, unverified access, login throttling and session invalidation. Review the reference implementation before reuse.
F-035 · T04.02a: Add verified Google sign-in, safe account linking, optional email OTP and device alerts.
F-035 · T04.02b: Exercise session limits, Remember me, immediate revocation, sign-in history and OTP retry boundaries.
F-036 · T04.03a: Restrict the single-use CLI token to the setup wizard. Configure SMTP, verify email and issue recovery codes.
F-036 · T04.03b: Prove setup cannot be reused, normal login requires email OTP and emergency recovery works during SMTP failure.
F-037 · T05.01a: Validate names, reserved subdomains, suggestions and limits. Create the site, hostname claim and empty draft together.
F-037 · T05.01b: Race two owners for one address and two requests for the last slot. Verify no orphan or duplicate claims.
F-038 · T05.02a: Preserve identity, usage and history through rename. Test timed reservations, reversion and rate limits.
F-038 · T05.02b: Test seven-day trash, capacity checks, offline restoration and confirmed purge. Record permanent deletion independently and never revive old links.
F-039 · T06.01a: Expose HTTPS Streamable HTTP at `/mcp`. Implement hashed credentials, one-time display, expiry, deactivation, revocation and token limits.
F-039 · T06.01b: Reject plaintext, cookie-only and unauthorized access. Verify issuance replay hides the secret and password changes leave MCP credentials independent.
F-040 · T06.02a: Use shared site use cases for discovery and permitted management. Enforce owner scope, channel restrictions and layered rate limits.
F-040 · T06.02b: Exercise idempotent retries, conflicting requests, progress, cancellation and disconnects.
F-041 · T06.03a: Prepare the setup prompt. The separate templates per client were replaced by one set of connection details on 2026-12-29.
F-041 · T06.03b: Demonstrate real site discovery and creation. T13.01 repeats the journey with a scripted MCP client instead of one check per client.
F-042 · T07.01a: Bind leases to work sessions, revisions and draft generations. Test two assistants sharing one token.
F-042 · T07.01b: Exercise expiry, forced release, cancellation, permitted completion and late writes after revocation.
F-043 · T07.02a: Validate the whole manifest and reserve net unique-byte growth per account and capped site. Separate staging space from billable usage.
F-043 · T07.02b: Race reservations, test equal-sized replacement with surviving trash references and verify both five-minute admission paths and processing clocks.
F-044 · T07.03a: Resume verified files with the original token. Check hashes, permitted content, scan results and signature updates before exposure.
F-044 · T07.03b: Interrupt processing, change references and revoke access during scanning. Prove atomic commit, preservation of the last clean draft and resource reclamation.
F-045 · T07.04a: Add MCP editing and sharing tools. Issue a stable link on the first clean change and implement explicit revocation.
F-045 · T07.04b: Verify private staging, access restrictions, `no-store`, no indexing and no changes to the live site.
F-046 · T08.01a: Validate root content, summary and versioned settings. Allocate a monotonic number, rotate the draft and create a fixed preview atomically.
F-046 · T08.01b: Verify unchanged snapshot reuse, settings-only changes, preview revocation and continued draft editing.
F-047 · T08.02a: Implement rolling retention, reduced limits, protected live versions, trash, restore and Dashboard-only purge.
F-047 · T08.02b: Test save-before-reset at limits two and fifty. Reject target eviction before any change and offer explicit alternatives.
F-048 · T08.03a: Validate sitemap routes and run non-blocking per-page and version checks with localized findings.
F-048 · T08.03b: Compare reports, flag broken references and leave unverifiable SPA routes unpenalized. Verify no automatic publication.
F-049 · T09.01a: Separate capture from live selection. Support retained publication, unpublishing and rollback with explicit draft replacement.
F-049 · T09.01b: Interrupt each commit boundary. Check prior live access, preview expiry, draft state and the protected rollback target.
F-050 · T09.02a: Implement host and access checks, redirects, manifest lookup, directory indexes, SPA fallback, custom 404s and live indexing controls.
F-050 · T09.02b: Test case-only mismatches, stale links, rename, ranges, conditional requests and warm-cache publication and rollback at unchanged URLs.
F-051 · T09.03a: Measure actual compressed and partial bytes. Update site and account counters together and block new requests immediately on exhaustion.
F-051 · T09.03b: Test pooled, independent and hybrid limits, top-ups, UTC rollover, in-flight overage, disconnects and restarts.
F-052 · T09.04a: Aggregate requests, page views and traffic separately from enforcement. Verify bot exclusions, retention and alert thresholds.
F-052 · T09.04b: Have a real assistant edit, preview, continue editing, publish and roll back. Verify the public result independently in a browser.
F-053 · T10.01a: Build the public landing page, resumable onboarding, overview, site management, analytics, MCP controls and account settings.
F-053 · T10.01b: Verify responsive layouts, both themes, keyboard access, Turkish and English, and consistency with MCP results.
F-054 · T10.02a: Implement the notification center, live updates, reconnect recovery, activity history and channel preferences.
F-054 · T10.02b: Check optional and mandatory quota notices, per-token throttling, retention and authenticated event isolation.
F-055 · T10.03a: Implement owner deletion, cancellation, offline recovery, permanent deletion and independent deletion records.
F-055 · T10.03b: Prepare OTP-authorized ZIP and JSON exports. Verify owner-only access, deadlines, expiry and cancellation on permanent deletion.
F-055 · T10.03c: Support automatic scoped regeneration without a new charge or deadline extension. Verify administrator integration in T11.04.
F-056 · T11.01a: Add administrator management, last-admin protection, fresh challenges and time-limited read-only support.
F-056 · T11.01b: Verify direct mutation denial, credential exclusion, owner notification, real-actor audit and retention.
F-057 · T11.02a: Implement overrides, suspension, administrator deletion, emergency revocation, maintenance and scoped restore authorization.
F-057 · T11.02b: Verify overlapping blocks, automatic expiry, independent session and token revocation, service availability and operator health views.
F-058 · T11.03a: Test encrypted SMTP replacement, retries, audited resends, template previews and mail metadata cleanup.
F-058 · T11.03b: Verify localized announcements, targeting, preferences, scheduling, resurfacing, version rollback and CSV metrics.
F-059 · T11.04a: Restrict one site after a two-site archive is ready. Deny the old ZIP immediately and verify filtered files and metadata.
F-059 · T11.04b: Race a second restriction or permanent deletion against regeneration. Verify stale results cannot be downloaded.
F-060 · T12.01a: Build versioned GHCR images, validate configuration and secrets, coordinate TypeORM migrations and require manual approval.
F-060 · T12.01b: Rehearse empty installation, upgrades, incompatible schemas, failed health checks and compatible rollback in isolation.
F-061 · T12.02a: Verify NFS mounts, consistent full and incremental backups, retention, checksums, independent keys and failure alerts.
F-061 · T12.02b: Protect current deletion and security records outside dated backups. Prove unavailable or incomplete records prevent unsafe access.
F-062 · T12.03a: Exercise CLI recovery on verified empty and occupied targets. Restore linked files and database state without restoring Redis.
F-062 · T12.03b: Verify deletion, revocation, suspension, password and recovery-code changes. Rebuild safe work only and prepare the timed clean-VPS procedure.
F-063 · T12.04a: Preview and audit account, site and version restores. Protect existing state and unrelated accounts.
F-063 · T12.04b: Test conflicts, failed validation, rollback and current restrictions. Require this evidence before closing phase 12.
F-064 · T13.01a: Record revision, image identities, scripted client version, environments, inputs and redacted evidence.
F-064 · T13.01b: Connect a scripted MCP client with the issued connection details. Verify upload through rollback over MCP and compare the result in a browser.
F-065 · T13.02a: Exercise negative access, concurrency, quota, interruption, recovery, accessibility and localization paths on the candidate.
F-065 · T13.02b: Review migrations, security, coverage and cleanup. Resolve blockers, repeat affected checks and obtain candidate acceptance.
F-066 · T14.01a: Build the images on the server from the approved commit and repeat the T13.01 journey on them. Verify the approved images, target state, DNS, SMTP, NFS, secrets, legal documents, monitoring and support access.
F-066 · T14.01b: Keep registration closed. Complete setup, verify administrator recovery and validate the initial full backup. Keep service closed on failure.
F-067 · T14.02a: Verify public HTTP delivery, HTTPS management, MCP, mail, publication and rollback. Measure clean-VPS recovery against 24-hour RPO and 8-hour RTO with controlled data.
F-067 · T14.02b: Review evidence and remaining risks with the owner. Open registration only after release approval; monitor service and backup health.
-->
