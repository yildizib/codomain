# Codomain — Product vision and scope

Codomain lets people create, edit, share, version and publish static websites through their own AI assistant. This document describes the intended experience. It distinguishes the previous release plan from decisions still open for the new product.

## 1. What is Codomain?

The customer describes a website in natural language. Their assistant creates the content, and Codomain provides the infrastructure to share work in progress, review a specific version and publish it at a stable address.

> Create with AI, refine through conversation, publish instantly.

## 2. The problem

An AI assistant can generate a website, but the customer still has to get it online. Where do the files go? How do they connect a domain, enable HTTPS, publish changes or restore yesterday's site?

Customers should be able to do all of this without learning FTP, Git, server administration or deployment pipelines.

## 3. Differentiation

Customers bring their own assistant rather than learning a proprietary site editor. The Model Context Protocol (MCP) connects that assistant to hosting, shareable drafts, fixed previews and version management. Codex is the first supported client. Other MCP clients are a future opportunity.

## 4. Potential customers

| Customer | Example use |
| --- | --- |
| Individual | Publish a personal site. |
| Freelancer or agency | Send a client a fixed preview while continuing to edit. |
| Small business | Maintain a company site or restaurant menu. |
| Designer | Publish a portfolio. |
| Developer or student | Share a prototype, demo or project. |
| Founder | Launch a landing page. |

These are potential audiences. The primary customer segment remains open.

## 5. Customer journey

An architect wants to publish a site for Atlas Architecture.

1. **Register.** The architect accepts the current policies, verifies their email and signs in.
2. **Choose an address.** They reserve `atlas.codomain.example` in the dashboard.
3. **Connect Codex.** They issue a token and follow the dashboard's copyable setup instructions.
4. **Create the site.** They ask Codex: “Build a modern Atlas Architecture site with home, about, projects and contact pages.” Codex discovers the site by name, opens a draft, submits files, tracks processing and returns the working link. The architect never needs an internal site ID.
5. **Refine it.** “Make the logo larger, use a white background and add a project category.” The same draft link shows the updated site once the complete change passes validation.
6. **Request feedback.** “Give me a preview I can send to my client.” The client gets a fixed snapshot, even if editing continues.
7. **Publish.** “The client approved it. Publish that version.” The approved snapshot appears at `atlas.codomain.example`.

## 6. Draft, preview and live

| Surface | Example address | What visitors see |
| --- | --- | --- |
| Draft | `draft-abc123.atlas.codomain.example` | The latest clean edit at a reusable working link. |
| Preview | `pr-xyz789.atlas.codomain.example` | One retained version, unaffected by later edits. |
| Live | `atlas.codomain.example` | The version selected for public release. |

A new draft starts from an explicitly selected retained version if supplied. Otherwise it uses the newest deployed preview, then the live version, then empty content. Adding, replacing or deleting files in the draft does not change the live site or consume retained versions.

Anyone with a draft or preview link can view it. The owner can revoke either link. Removing a version also ends access to its previews.

The assistant can publish an eligible draft directly or select a retained version, including a previous one. The owner can take the publication offline.

## 7. Version management

Consider a site with version 4 live, version 5 under client review and further work in a draft. The customer can publish version 5, restore an earlier version or ask the assistant to start a new draft from version 3.

- Deploying a clean draft to preview or live creates a version only when needed. Retries and unchanged retained snapshots reuse the existing version.
- The existing retention policy keeps the newest 50 versions per site and protects older live or applicable legacy rollback versions. A preview link alone does not prevent removal.
- A failed deployment preserves the prior live site. Operations must respect offline status.
- A stale draft cannot silently replace newer work. The assistant can reapply changes to the latest baseline or explicitly deploy the older draft against the current revision it observed.

## 8. Supported content

Draft, preview and live support HTML, CSS, browser JavaScript, images, fonts and inline PDF. DOC, DOCX and ZIP files are downloads. ZIP archives are served as opaque files. Native executables are rejected.

Static output from tools such as React or Vue may fit this model if it passes the same file and browser requirements. Customer server-side runtimes and databases are outside the current scope.

## 9. Upload and publication integrity

Accepted batches enter private quarantine and a durable processing queue. Codomain validates the files and scans them with ClamAV before exposing the content. The assistant can follow the outcome.

If a change touches ten files, visitors see all ten changes together or none of them. Pending, rejected or interrupted edits preserve the previous clean state when available.

## 10. Domain management

- **Platform subdomains.** Customers reserve an address on the platform. The initial allowance is five per account. A Super Admin can change the allowance, and concurrent requests must respect it.
- **Existing customer domains.** Customers prove ownership through DNS and upload a matching certificate. The dashboard distinguishes domain verification, certificate status and serving availability.
- **Future domain services.** The previous MVP deferred custom-host serving, registrar purchases and paid SSL. Domain search, purchase, DNS management, certificates and custom-host publication are candidates for a later release.

## 11. Customer dashboard

The dashboard gives customers ownership and control while routine editing happens through the assistant. It supports registration, policy acceptance, email verification, sign-in and account recovery.

Proposed navigation:

- **Overview and sites:** draft, preview and live URLs, selected versions, processing outcomes and publication controls.
- **Domains and certificates:** platform addresses, custom domains and certificate status.
- **AI connections:** token management and Codex setup instructions.
- **Activity and account:** private history, account settings and recovery.

## 12. MCP and AI integration

An assistant can discover owned sites, select a site, open a draft, submit file changes, track processing, create previews, select retained versions, publish directly and roll back.

Customers can issue, activate, deactivate and revoke tokens. A token's secret is displayed only when issued. The existing model grants each active token access to all sites owned by its verified, active account, including direct publication. Site- or action-specific permissions remain open for evaluation.

## 13. Roles and account status

Active verified customers manage their own sites, tokens and publications. Inactive customers can still sign in, read their records and take publications offline. Deactivation does not automatically unpublish existing live sites.

Customers cannot access another account's private records. Super Admin responsibilities are limited to platform management.

## 14. Super Admin

The Super Admin manages account and domain status, recorded usage and the live subdomain allowance. State changes record who acted, through which channel, when and with what outcome. Customer activity remains distinct from administrative oversight.

## 15. Previous MVP and rollout

The previous roadmap provides context for deciding the new MVP:

1. **Shared drafts and publishing:** editing, scanning, previews, live publication, retained versions and rollback.
2. **Customer onboarding and domain preparation:** verified accounts, dashboard, platform addresses, real Codex onboarding, DNS proof, certificate upload and administration.
3. **Operational acceptance:** verify restart, upgrade and encrypted recovery on a clean VPS. Recovery includes database records, uploaded and published content, certificate material, link revocation and pending work.
4. **Custom-domain launch:** verify actual registrar, DNS, paid SSL and linked publication behavior before opening these services.

This sequence describes previous goals, not evidence of completion or a commitment to the same release order.

## 16. Open product decisions

- Who is the primary customer? What belongs in free and paid plans?
- What storage, bandwidth and file-size limits apply?
- Do customers need teams, organizations or site-specific tokens?
- Which AI clients should follow Codex?
- When should custom domains go live, and which platform domain should customers use?
- What mobile dashboard experience and analytics are needed?

The previous proposal used HTTP for customer sites under `.dev`. Browsers enforce HTTPS for that suffix through HSTS preloading. HTTPS across all surfaces is the recommendation, pending a new decision.

## 17. Product positioning

Codomain combines static hosting and version management with an AI assistant that can operate the publishing workflow. The customer retains ownership and control.

A restaurant owner should be able to say “Build my site,” then “Update the prices and share a fixed preview,” and finally “Publish it.” They should never have to manage a server.

## 18. Product definition

**Codomain is a web hosting and publishing platform where customers use natural language with their own AI assistants to create, develop, share, version and publish static websites.**
