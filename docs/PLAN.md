# Codomain MVP delivery plan

The [product brief](product.md) defines the revised customer flow. The [previous plan](PLAN-prev1.md) and [previous task register](TASKS-prev1.md) preserve the original acceptance scope and evidence.

## Roadmap

| Phase | Goal | Exit criterion |
| --- | --- | --- |
| [1. Shared draft and publication](TASKS.md#phase-1-shared-draft-and-publication) | AI edits drafts and deploys immutable versions. | Share a changing draft, an immutable preview, and a fixed live URL. Demonstrate scan gating, concurrency, and retention. |
| [2. Customer onboarding and domain preparation](TASKS.md#phase-2-customer-onboarding-and-domain-preparation) | A new customer can connect Codex and configure a customer domain for future use. | Complete the first publication through the real panel and Codex. Verify custom DNS and certificate states with serving and purchasing gated. |
| [3. Operational acceptance](TASKS.md#phase-3-operational-acceptance) | Deploy and recover the first general release on a single VPS. | Release QA and Product Owner acceptance on one exact candidate, with dashboard HTTPS, customer HTTP and a clean-VPS restore. |
| [4. Custom domain launch](TASKS.md#phase-4-custom-domain-launch) | Enable authorized registrar and paid SSL operations and custom-host serving. | Verify actual provider, purchase, linked publication, and recovery behavior under explicit operating authorization. |

## Acceptance criteria

| ID | Behavior | Evidence owner and stage |
| --- | --- | --- |
| K1 | A new verified owner allocates a subdomain, issues a token, connects real Codex from panel instructions, and discovers the intended site without copying an internal ID. | Independent Tester, integrated browser and real Codex. |
| K2 | Draft updates are atomic after validation and real ClamAV scanning. Pending or rejected operations preserve the prior clean revision. No version is created by editing. | Independent Tester, PostgreSQL, Worker, ClamAV and Caddy. |
| K3 | Draft links are shareable and revocable. Preview binds a retained version and is accessible until revoked or removed. All three surfaces support the approved browser content. | Independent Tester, browser fixture and public HTTP on the release candidate. |
| K4 | Active tokens directly deploy or select versions. Stale deploy requires explicit resolution. Retries are idempotent, the prior live version survives failed writes, offline state is respected, and the existing 50-version policy applies. | Independent Tester, MCP and concurrent PostgreSQL scenarios. |
| K5 | Customer domain proof and certificate upload are usable. Purchases and first-release custom hostname serving are closed across UI, MCP and background processing. | Independent Tester, controlled DNS and TLS fixtures. |
| K6 | Account isolation, permissions, quota, audit history and legacy route compatibility remain verifiable on the release candidate. | Independent Tester, PostgreSQL and browser regression. |
| K7 | PostgreSQL, durable files and TLS material survive an approved upgrade and restart. Public traffic enters via Caddy. The exact dashboard host uses Let’s Encrypt HTTPS, and customer content routes use HTTP. | Independent Tester, one VPS and a separate external client. |
| K8 | Consistent encrypted backup restores onto a clean VPS, including live content, draft and preview links, revoked state and pending work. Missing or corrupt references block public ingress. | Independent Tester, authorized backup destination and clean VPS. |
| K9 | Exact candidate has applicable checks, review with architectural assessment, independent test, release QA and Product Owner acceptance. | Reviewer, Tester, QA and Product Owner on the fixed candidate. |
| K10 | Actual registrar, DNS, paid SSL and public linked custom hostname publication are verified for the later opening. | Independent Tester in separately authorized provider and public environments. |

## Implementation and rollout

Use the [project quality profile](quality-profile.md) for applicable checks. Keep the existing Web, MCP, Worker, PostgreSQL, ClamAV and Caddy deployment. Historical deliveries are evidence for their original contracts. Preserve existing live selections and legacy preview access through the additive transition. Route the dashboard and authenticated MCP through Let’s Encrypt HTTPS on `codomain.ibrahimyildiz.dev`. Route customer live hosts and nested draft and preview hosts through HTTP. Verify DNS at both depths, route isolation, and the absence of customer certificate requests or automatic HTTPS redirects. Record backup destination, retention, acceptable data loss and recovery time under T-007 before choosing a schedule.

## Public browser deployment decision

The requested customer routes are HTTP beneath `codomain.ibrahimyildiz.dev`. The .dev registry enforces HTTPS in normal browsers through HSTS preloading. Public browser acceptance is blocked until the customer suffix or customer transport changes. Keep local HTTP fixture verification on a suitable test suffix. The exact dashboard and MCP HTTPS decision remains in force. [Registry policy](https://www.registry.google/policies/registration/dev/).
