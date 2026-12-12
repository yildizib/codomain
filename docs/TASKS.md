# Codomain MVP task register

The [delivery plan](PLAN.md) defines phase exits, [K1–K15](PLAN.md#acceptance-criteria) and [open decisions](PLAN.md#decisions-before-implementation). All 22 items are mandatory. P0 covers the first HTTPS release and its recovery baseline. P1 covers the remaining MVP scope. All items start in **Pending** status.

## Phase 1

First HTTPS publication, durable storage and external recovery.

| Item and records | Priority | Owner | Status | Dependencies | Deliverable and completion evidence | Criteria |
| --- | --- | --- | --- | --- | --- | --- |
| T-001 · [Plan](features/T-001-architecture-contracts/plan.md) · [Tasks](features/T-001-architecture-contracts/tasks.md) · [Record](features/T-001-architecture-contracts/teslim-kaydi.md) | P0 | Architect | Tamamlandı | — | Record the NestJS, TypeORM, PostgreSQL and Caddy decisions. Define site and hostname boundaries, MCP approval and upload contracts, storage ownership, service access and platform TLS. Resolve channel permissions against the product brief. | K1–K3, K10–K11, K13–K15 |
| T-002 · [Plan](features/T-002-production-deployment/plan.md) · [Tasks](features/T-002-production-deployment/tasks.md) · [Record](features/T-002-production-deployment/teslim-kaydi.md) | P0 | Developer | Tamamlandı | T-001 | Deliver the versioned image, Compose services, external volumes, private networks, Caddy ingress and single migration job. Demonstrate clean installation and an update against existing data. A missing production volume or failed migration stops deployment. | K13–K14 |
| F-001 · [Plan](features/F-001-account-registration/plan.md) · [Tasks](features/F-001-account-registration/tasks.md) · [Record](features/F-001-account-registration/teslim-kaydi.md) | P0 | Developer | Tamamlandı | T-002 for integration | Register with explicit policy acceptance. Store registration time, IP, policy versions and acceptance time. Require verified email for sign-in and display account status with a label and color. | K1, K6 |
| F-002 · [Plan](features/F-002-mcp-credentials/plan.md) · [Tasks](features/F-002-mcp-credentials/tasks.md) · [Record](features/F-002-mcp-credentials/teslim-kaydi.md) | P0 | Developer | Tamamlandı | F-001 | Deliver MCP connection instructions and token issuance, activation and revocation. Reveal the raw token once. Enforce account status, token validity and resource ownership on protected requests through Caddy. | K1, K6, K14 |
| F-003 · [Plan](features/F-003-platform-subdomains/plan.md) · [Tasks](features/F-003-platform-subdomains/tasks.md) · [Record](features/F-003-platform-subdomains/teslim-kaydi.md) | P0 | Developer | Tamamlandı | F-001, F-002 | Allocate a chosen or suggested subdomain from dashboard or MCP. Store one domain record per full hostname. Verify uniqueness and the default allowance of five under concurrent allocation. | K1, K7 |
| F-004 · [Plan](features/F-004-durable-mcp-uploads/plan.md) · [Tasks](features/F-004-durable-mcp-uploads/tasks.md) · [Record](features/F-004-durable-mcp-uploads/teslim-kaydi.md) | P0 | Developer | Tamamlandı | F-002, F-003 | Persist files in private quarantine before acceptance. Commit operation and processing job together. Exercise identical retry, conflicting retry and restart with an accepted upload pending. | K3, K13 |
| F-005 · [Plan](features/F-005-scanning-and-preview/plan.md) · [Tasks](features/F-005-scanning-and-preview/tasks.md) · [Record](features/F-005-scanning-and-preview/teslim-kaydi.md) | P0 | Developer | Tamamlandı | F-004 | Validate paths and boundaries and scan every file with ClamAV. Seal clean content in durable storage. Verify blocked, expired and revoked previews and isolation from dashboard credentials. | K2, K13–K14 |
| F-006 · [Plan](features/F-006-approved-publication/plan.md) · [Tasks](features/F-006-approved-publication/tasks.md) · [Record](features/F-006-approved-publication/teslim-kaydi.md) · [PR #29](https://github.com/yildizib/codomain/pull/29) | P0 | Developer | Engelli | F-005 | Local publication flow accepted for integration. F-006/T10 tracks matching public HTTPS bytes and separate-host ingress for release acceptance. | K1–K2, K13–K14 |
| T-005 · [Plan](features/T-005-offsite-backup-and-restore/plan.md) · [Tasks](features/T-005-offsite-backup-and-restore/tasks.md) · [Record](features/T-005-offsite-backup-and-restore/teslim-kaydi.md) · [Issue #30](https://github.com/yildizib/codomain/issues/30) | P0 | Developer | Engelli | T-002, F-004, F-006 | Implement consistent encrypted off-VPS backup and restore. Exercise the first site and database on a clean host, including quarantine, sealed content, HTTPS data and manifest validation. | K15 |

## Phase 2

Safe updates, rollback and version retention.

| Item and records | Priority | Owner | Status | Dependencies | Deliverable and completion evidence | Criteria |
| --- | --- | --- | --- | --- | --- | --- |
| F-007 · [Plan](features/F-007-site-status-and-history/plan.md) · [Tasks](features/F-007-site-status-and-history/tasks.md) · [Record](features/F-007-site-status-and-history/teslim-kaydi.md) · [PR #34](https://github.com/yildizib/codomain/pull/34) | P1 | Developer | Tamamlandı | F-006 | Owner site history passed, including safe failure display and preservation of the prior live version in the combined F-008 scenario. | K1, K4–K5 |
| F-008 · [Plan](features/F-008-updates-rollback-and-offline-control/plan.md) · [Tasks](features/F-008-updates-rollback-and-offline-control/tasks.md) · [Record](features/F-008-updates-rollback-and-offline-control/teslim-kaydi.md) · [Issue #33](https://github.com/yildizib/codomain/issues/33) | P1 | Developer | Tamamlandı | F-006 | Approved rollback, independent offline control and failure preservation passed on PR #35. | K4, K6, K10 |
| F-009 · [Plan](features/F-009-version-retention/plan.md) · [Tasks](features/F-009-version-retention/tasks.md) · [Record](features/F-009-version-retention/teslim-kaydi.md) · [Issue #36](https://github.com/yildizib/codomain/issues/36) | P1 | Developer | Tamamlandı | F-007, F-008 | Dashboard and MCP version management passed. Newest-50 pruning protects selected versions and valid rollback targets. | K5 |

## Phase 3

Account controls, customer activity and administration. Phase 3 local acceptance passed: both account states, private histories, concurrent allocation and reconnect refresh independently verified.

| Item and records | Priority | Owner | Status | Dependencies | Deliverable and completion evidence | Criteria |
| --- | --- | --- | --- | --- | --- | --- |
| F-010 · [Plan](features/F-010-account-recovery-and-permissions/plan.md) · [Tasks](features/F-010-account-recovery-and-permissions/tasks.md) · [Record](features/F-010-account-recovery-and-permissions/teslim-kaydi.md) · [Issue #38](https://github.com/yildizib/codomain/issues/38) | P1 | Developer | Tamamlandı | F-001, F-002, F-008, F-009 | Verified mailbox recovery, session invalidation and the active and inactive account rules passed independent acceptance. | K6 |
| F-011 · [Plan](features/F-011-customer-activity-history/plan.md) · [Tasks](features/F-011-customer-activity-history/tasks.md) · [Record](features/F-011-customer-activity-history/teslim-kaydi.md) · [Issue #40](https://github.com/yildizib/codomain/issues/40) | P1 | Developer | Tamamlandı | T-002, F-002, F-008 | Private activity, authenticated outcomes, retained removals and tested secret exclusion passed independent acceptance. | K8 |
| F-012 · [Plan](features/F-012-account-and-domain-administration/plan.md) · [Tasks](features/F-012-account-and-domain-administration/tasks.md) · [Record](features/F-012-account-and-domain-administration/teslim-kaydi.md) · [Issue #42](https://github.com/yildizib/codomain/issues/42) | P1 | Developer | Tamamlandı | F-003, F-009, F-010, F-011 | Account/domain administration, attributed history, exact recorded content usage and owner domain changes passed independent acceptance. | K6, K8 |
| F-013 · [Plan](features/F-013-live-quota-configuration/plan.md) · [Tasks](features/F-013-live-quota-configuration/tasks.md) · [Record](features/F-013-live-quota-configuration/teslim-kaydi.md) · [Issue #44](https://github.com/yildizib/codomain/issues/44) | P1 | Developer | Tamamlandı | F-003, F-012 | Authorized audited quota changes, non-destructive reduction, actual Web/MCP reconnect and authoritative concurrent allocation passed independent acceptance. | K7–K8 |

## Phase 4

Paid custom domains and HTTPS.

| Item and records | Priority | Owner | Status | Dependencies | Deliverable and completion evidence | Criteria |
| --- | --- | --- | --- | --- | --- | --- |
| F-014 · [Plan](features/F-014-connect-existing-domains/plan.md) · [Tasks](features/F-014-connect-existing-domains/tasks.md) · [Record](features/F-014-connect-existing-domains/teslim-kaydi.md) · [Issue #46](https://github.com/yildizib/codomain/issues/46) | P1 | Developer | Tamamlandı | F-003, F-008 | Entitled owned requests, exact synthetic DNS proof, unique Pending attachment and preserved platform publication passed independent local acceptance; external activation is separate. | K9 |
| F-015 · [Plan](features/F-015-domain-purchase/plan.md) · [Tasks](features/F-015-domain-purchase/tasks.md) · [Record](features/F-015-domain-purchase/teslim-kaydi.md) · [Local issue #48](https://github.com/yildizib/codomain/issues/48) · [Operating gate #49](https://github.com/yildizib/codomain/issues/49) | P1 | Developer | Engelli | F-014 | Local contract accepted; provider operating gate deferred to Phase 5 and does not block local F-016. Real registration/DNS remain outstanding. | K9 |
| F-016 · [Plan](features/F-016-custom-https-and-linked-publication/plan.md) · [Tasks](features/F-016-custom-https-and-linked-publication/tasks.md) · [Record](features/F-016-custom-https-and-linked-publication/teslim-kaydi.md) · [Local #52](https://github.com/yildizib/codomain/issues/52) · [External #53](https://github.com/yildizib/codomain/issues/53) | P1 | Developer | Engelli | F-008, F-014, F-015 local | Local certificate paths, trusted two-host HTTPS, shared publish/rollback, independent Offline and recovery accepted; public provider/SSL evidence deferred to Phase 5. | K9–K10 |

## Phase 5

Independent operational verification and final acceptance.

| Item and records | Priority | Owner | Status | Dependencies | Deliverable and completion evidence | Criteria |
| --- | --- | --- | --- | --- | --- | --- |
| T-003 · [Plan](features/T-003-worker-and-mcp-recovery-verification/plan.md) · [Tasks](features/T-003-worker-and-mcp-recovery-verification/tasks.md) · [Record](features/T-003-worker-and-mcp-recovery-verification/teslim-kaydi.md) · [Issue #55](https://github.com/yildizib/codomain/issues/55) | P1 | Product Owner | Entegrasyona hazır | F-004, F-005, F-006 local, F-008 | Local recovery accepted on `fc2520a`: two MCP instances and competing Workers, one resulting version/publication after restart. Delivery integration and closure pending. Actual VPS/external ingress is separate. | K11, K13 |
| T-006 · [Plan](features/T-006-clean-vps-recovery-verification/plan.md) · [Tasks](features/T-006-clean-vps-recovery-verification/tasks.md) · [Record](features/T-006-clean-vps-recovery-verification/teslim-kaydi.md) | P1 | Tester | Pending | T-005, F-008, F-009, F-016 | Independently verify redeployment, restart, Caddy-only external ingress and clean-VPS restore using a custom HTTPS site, version history and a pending upload. Test missing or corrupt content before opening traffic. | K13–K15 |
| T-004 · [Plan](features/T-004-mvp-release-acceptance/plan.md) · [Tasks](features/T-004-mvp-release-acceptance/tasks.md) · [Record](features/T-004-mvp-release-acceptance/teslim-kaydi.md) | P1 | Product Owner | Pending | All other 21 items | Record the integrated commit, full build, applicable checks, independent Tester results, Reviewer's report with Architect assessment, and the final acceptance decision. | K1–K15 |

## Delivery records

Each main row links to the feature plan, leaf task register and delivery record. Track each implementation, integration (when needed), independent test, review and acceptance assignment there. Record the candidate commit and evidence before closure. Test and review the same commit. Report execution progress from completed leaf tasks divided by total leaf tasks.
