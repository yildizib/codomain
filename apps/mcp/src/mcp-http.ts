import type { IncomingMessage, ServerResponse } from "node:http";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

type Authenticate = (
  secret: string,
) => Promise<{ accountId: string; tokenId: string } | undefined>;

export async function handleMcpRequest(
  request: IncomingMessage,
  response: ServerResponse,
  body: unknown,
  authenticate: Authenticate,
  panelOrigin: string,
) {
  response.setHeader("Cache-Control", "no-store");
  if (request.headers["x-forwarded-proto"] !== "https") {
    response.writeHead(403).end();
    return;
  }
  const origin = request.headers.origin;
  if (origin !== undefined && origin !== panelOrigin) {
    response.writeHead(403).end();
    return;
  }
  const authorization = request.headers.authorization;
  const credential = /^Bearer (cdm_[A-Za-z0-9_-]{43})$/i.exec(
    authorization ?? "",
  )?.[1];
  if (!credential || !(await authenticate(credential))) {
    response.writeHead(401, { "WWW-Authenticate": "Bearer" }).end();
    return;
  }
  if (request.method !== "POST") {
    response.writeHead(405, { Allow: "POST" }).end();
    return;
  }
  const server = new Server(
    { name: "Codomain", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [] }));
  const transport = new StreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(request, response, body);
  } finally {
    await server.close();
  }
}
