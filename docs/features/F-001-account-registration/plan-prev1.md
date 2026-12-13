# F-001 · Account registration

> **Previous plan.** Historical scope and delivery evidence belong to revision 1.

[Phase 1 register](../../TASKS-prev1.md#phase-1) · [MVP criteria](../../PLAN-prev1.md#acceptance-criteria) · [Detailed tasks](tasks-prev1.md) · [Delivery record](teslim-kaydi.md)

**Audience:** New customer. **Delivery owner:** Developer. **Integration prerequisite:** T-002.

## Outcome

Register with explicit policy acceptance. Store registration time, IP, policy versions and acceptance time. Require verified email for sign-in and display account status with a label and color.

## Acceptance

These local criteria contribute to K1, K6 in the MVP plan.

| ID | Required result |
| --- | --- |
| K1 | Capture explicit policy acceptance, versions, registration IP and timestamps with the account. |
| K2 | Deliver verification email and gate dashboard sign-in on successful verification. |
| K3 | Render account status as text and color after sign-in for both account states. |
| K4 | Compare verified and unverified sign-in and inspect the persisted consent evidence. |

## Acceptance scenario

A customer who accepts the presented policies and verifies the email can sign in. Missing consent prevents registration and an unverified account cannot sign in.

## Architecture and sequencing

Record consent and account transitions when the account changes so F-011 can read them later. [ADR-0001](../../architecture/adr/0001-application-runtime-and-postgresql.md) · [ADR-0002](../../architecture/adr/0002-site-versions-and-hostname-state.md) · [ADR-0006](../../architecture/adr/0006-shared-access-rules-and-activity.md)

On 2026-12-04 the Architect advised starting T1–T3 on the accepted runtime and access contracts. The Product Owner approved this sequence. F-001 owns the minimal Web entry point, account migrations and email flow. T-002 owns production ingress, deployment and the migration gate. T4 requires T-002 so the candidate can demonstrate consent IP capture behind Caddy and email verification on the deployed Web service. Verified active and inactive accounts can sign in.
