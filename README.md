# Codomain

Codomain lets individuals, freelancers and small businesses create, review and publish static websites through their own AI assistants.

## The problem

Publishing a website usually means learning FTP, Git, hosting and deployment tools. When an AI assistant builds the site, it still needs a safe place to put the files. A client also needs a fixed version to review while the work goes on.

## How it works

Codomain hosts the static output and checks it. The customer brings the AI assistant. The assistant talks to Codomain through the Model Context Protocol (MCP). A typical journey:

1. Register, create a site and choose its address on a platform subdomain.
2. Connect an assistant. The Dashboard gives one copyable setup prompt. The assistant configures itself from it.
3. Ask the assistant to build or change the site. It uploads the files and gets a draft link.
4. Ask for a preview. The client sees a fixed version. Later edits do not change it.
5. Publish the approved version. Visitors see exactly that version.
6. Roll back to an older version when needed. The current draft is kept.

Safeguards:

- An upload is applied as a whole batch or not at all. Files are scanned before use. A failed upload leaves the last clean draft in place.
- A failed publication leaves the previous live site in place.
- The customer controls publication and recovery in the Dashboard as well as through the assistant.
- Tokens are shown once and stored only as hashes. The customer can revoke them.
- Storage and traffic limits are enforced on the server.

## Assistants

Any assistant that supports MCP over Streamable HTTP with a bearer token can connect. Codomain has not been tested with every assistant.

## Parts of the system

| Path                                   | Role                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `apps/web`                             | Next.js landing page, customer Dashboard and admin panel                                              |
| `apps/api`                             | NestJS REST API and server-sent events                                                                |
| `apps/mcp`                             | NestJS MCP server for assistants                                                                      |
| `apps/worker`                          | Background jobs: uploads, scans, publishing, mail, exports                                            |
| `modules/`                             | Shared business capabilities: identity, sites, content, publishing, usage, communications, operations |
| `contracts/`, `locales/`, `templates/` | Public API contracts, Turkish and English text, mail and prompt templates                             |
| `deployment/`                          | Local and production Docker Compose configuration                                                     |

The data lives in PostgreSQL, accessed through TypeORM. Redis holds sessions and job queues.

## Run it locally

You need Node.js 24 or later (below 27), pnpm and Docker with the Compose plugin.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

To start the local services, follow [Local operation](docs/features/F-029-local-infrastructure/delivery-record.md#local-operation). Other checks: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:boundaries`.

## Status

V1 is in development and is not deployed to production.

The setup prompt gives one set of connection details for any assistant. The release candidate is under review as F-065 in the [task register](docs/tasks.md).

## Documents

- [Product](docs/product.md): what V1 must do.
- [Architecture](docs/architecture.md): how it is built.
- [Plan](docs/plan.md): the phases of the work.
- [Task register](docs/tasks.md): the status of each task.

## License

Copyright (C) 2026 the Codomain authors.

Codomain is free software: you can redistribute it and modify it under the terms of the [GNU Affero General Public License](LICENSE) as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It comes with no warranty. If you run a modified version as a network service, section 13 of the license requires you to offer its source code to the users of that service.

The license covers Codomain itself. It does not cover the websites that customers publish with it. Dependencies keep their own licenses.
