# Codomain MVP task register

[Delivery plan](PLAN.md) · [Previous task register](TASKS-prev1.md)

Progress counts completed leaf tasks only. Historical deliveries are credited once under T-010. The later custom launch is outside first-release acceptance.

## Phase 1. Shared draft and publication

| Item | Priority | Required | Status | Dependencies | Records |
| --- | --- | --- | --- | --- | --- |
| T-011 | P0 | Yes | Completed | None | Plan transition · [Plan](features/T-011-plan-transition/plan.md) · [Tasks](features/T-011-plan-transition/tasks.md) · [Record](features/T-011-plan-transition/delivery-record.md) |
| T-010 | P0 | Yes | Completed | None | Adopted foundations · [Plan](features/T-010-adopted-foundations/plan.md) · [Tasks](features/T-010-adopted-foundations/tasks.md) · [Record](features/T-010-adopted-foundations/delivery-record.md) |
| F-017 | P0 | Yes | In progress | T-010, T-011 | Working drafts · [Plan](features/F-017-working-drafts/plan.md) · [Tasks](features/F-017-working-drafts/tasks.md) · [Record](features/F-017-working-drafts/delivery-record.md) |
| F-018 | P0 | Yes | Waiting | F-017 | Version preview and direct publication · [Plan](features/F-018-direct-version-deployment/plan.md) · [Tasks](features/F-018-direct-version-deployment/tasks.md) · [Record](features/F-018-direct-version-deployment/delivery-record.md) |

## Phase 2. Customer onboarding and domain preparation

| Item | Priority | Required | Status | Dependencies | Records |
| --- | --- | --- | --- | --- | --- |
| F-019 | P0 | Yes | Waiting | F-017, F-018 | Dashboard and Codex onboarding · [Plan](features/F-019-panel-and-codex-onboarding/plan.md) · [Tasks](features/F-019-panel-and-codex-onboarding/tasks.md) · [Record](features/F-019-panel-and-codex-onboarding/delivery-record.md) |
| F-020 | P0 | Yes | Waiting | T-010 | Custom hostname and certificate preparation · [Plan](features/F-020-custom-domain-preparation/plan.md) · [Tasks](features/F-020-custom-domain-preparation/tasks.md) · [Record](features/F-020-custom-domain-preparation/delivery-record.md) |

## Phase 3. Operational acceptance

| Item | Priority | Required | Status | Dependencies | Records |
| --- | --- | --- | --- | --- | --- |
| T-007 | P0 | Yes | Waiting | F-017, F-018 | Encrypted offsite checkpoint · [Plan](features/T-007-offsite-checkpoint/plan.md) · [Tasks](features/T-007-offsite-checkpoint/tasks.md) · [Record](features/T-007-offsite-checkpoint/delivery-record.md) |
| T-008 | P0 | Yes | Waiting | T-007, F-020 | Clean VPS recovery · [Plan](features/T-008-platform-vps-recovery/plan.md) · [Tasks](features/T-008-platform-vps-recovery/tasks.md) · [Record](features/T-008-platform-vps-recovery/delivery-record.md) |
| T-009 | P0 | Yes | Waiting | F-017–F-020, T-007, T-008, T-010 | First general release acceptance · [Plan](features/T-009-revised-release-acceptance/plan.md) · [Tasks](features/T-009-revised-release-acceptance/tasks.md) · [Record](features/T-009-revised-release-acceptance/delivery-record.md) |

## Phase 4. Custom domain launch

| Item | Priority | Required | Status | Dependencies | Records |
| --- | --- | --- | --- | --- | --- |
| F-021 | P1 | Later opening | Waiting | F-020, T-009 | Later custom hostname and SSL launch · [Plan](features/F-021-custom-domain-launch/plan.md) · [Tasks](features/F-021-custom-domain-launch/tasks.md) · [Record](features/F-021-custom-domain-launch/delivery-record.md) |
