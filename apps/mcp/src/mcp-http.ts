import type { IncomingMessage, ServerResponse } from "node:http";
import type { UploadTransfer } from "@codomain/content/composition";
import { mcpSiteTools } from "@codomain/contracts/mcp-sites";
import type { RedisMcpAdmission } from "@codomain/usage/composition";
import type {
  claimMcpStorageNotices,
  claimMcpTrafficNotices,
} from "@codomain/usage/composition";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { McpRateLimited, type createMcpSiteTools } from "./mcp-site-tools.js";

type Authenticate = (
  secret: string,
) => Promise<{ accountId: string; tokenId: string } | undefined>;

interface McpHttpTools {
  admission: Pick<RedisMcpAdmission, "request" | "operation">;
  call: ReturnType<typeof createMcpSiteTools>;
  notices?: (actor: {
    tokenId: string;
    accountId: string;
  }) => ReturnType<typeof claimMcpTrafficNotices>;
  storageNotices?: (actor: {
    tokenId: string;
    accountId: string;
  }) => ReturnType<typeof claimMcpStorageNotices>;
}

function rateLimited(
  response: ServerResponse,
  limit: McpRateLimited,
  body: unknown,
) {
  const id =
    body &&
    typeof body === "object" &&
    "id" in body &&
    (typeof body.id === "number" || typeof body.id === "string")
      ? body.id
      : null;
  response
    .writeHead(429, {
      "Content-Type": "application/json",
      "Retry-After": String(limit.retryAfter),
      "X-RateLimit-Remaining": String(limit.remaining),
    })
    .end(
      JSON.stringify({
        jsonrpc: "2.0",
        id,
        error: {
          code: -32029,
          message: limit.message,
          data: { retryAfter: limit.retryAfter, remaining: limit.remaining },
        },
      }),
    );
}

export async function authenticateMcpRequest(
  request: IncomingMessage,
  response: ServerResponse,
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
  const actor = credential && (await authenticate(credential));
  if (!actor) {
    response.writeHead(401, { "WWW-Authenticate": "Bearer" }).end();
    return;
  }
  return actor;
}

const uploadAddress = z.object({
  siteId: z.uuid(),
  uploadId: z.uuid(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});

export async function handleMcpUpload(
  request: IncomingMessage,
  response: ServerResponse,
  parameters: unknown,
  authenticate: Authenticate,
  panelOrigin: string,
  admission: McpHttpTools["admission"],
  transfer: Pick<UploadTransfer, "receive">,
) {
  const actor = await authenticateMcpRequest(
    request,
    response,
    authenticate,
    panelOrigin,
  );
  if (!actor) return;
  const address = uploadAddress.safeParse(parameters);
  if (
    !address.success ||
    request.headers["content-type"] !== "application/octet-stream"
  ) {
    response.writeHead(400).end();
    return;
  }
  const limit = await admission.request(actor);
  const operation = limit.allowed
    ? await admission.operation(actor.accountId)
    : limit;
  if (!("release" in operation)) {
    response
      .writeHead(429, {
        "Retry-After": operation.retryAfter,
        "X-RateLimit-Remaining": operation.remaining,
      })
      .end();
    return;
  }
  const disconnected = new AbortController();
  const disconnect = () => {
    if (!request.complete) disconnected.abort();
  };
  request.once("close", disconnect);
  try {
    const result = await transfer.receive(
      actor,
      address.data,
      request.iterator({ destroyOnReturn: false }),
      disconnected.signal,
    );
    const codes = {
      staged: 200,
      "not-found": 404,
      stale: 409,
      "staging-full": 503,
      "length-mismatch": 422,
      "hash-mismatch": 422,
    };
    response
      .writeHead(codes[result.status], { "Content-Type": "application/json" })
      .end(JSON.stringify(result));
  } finally {
    request.removeListener("close", disconnect);
    request.resume();
    await operation.release();
  }
}

export async function handleMcpRequest(
  request: IncomingMessage,
  response: ServerResponse,
  body: unknown,
  authenticate: Authenticate,
  panelOrigin: string,
  tools: McpHttpTools,
) {
  const actor = await authenticateMcpRequest(
    request,
    response,
    authenticate,
    panelOrigin,
  );
  if (!actor) return;
  if (request.method !== "POST") {
    response.writeHead(405, { Allow: "POST" }).end();
    return;
  }
  const admitted = await tools.admission.request(actor);
  if (!admitted.allowed) {
    rateLimited(
      response,
      new McpRateLimited(admitted.retryAfter, admitted.remaining),
      body,
    );
    return;
  }
  response.setHeader("X-RateLimit-Remaining", String(admitted.remaining));
  const server = new Server(
    { name: "Codomain", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: Object.entries(mcpSiteTools).map(
      ([name, { description, input }]) => ({
        name,
        description,
        inputSchema: { ...z.toJSONSchema(input), type: "object" as const },
      }),
    ),
  }));
  let throttle: McpRateLimited | undefined;
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const operation = await tools.admission.operation(actor.accountId);
    if (!("release" in operation)) {
      if (!operation.allowed)
        throttle = new McpRateLimited(
          operation.retryAfter,
          operation.remaining,
        );
      return { content: [], isError: true };
    }
    try {
      const result = await tools.call(actor, params.name, params.arguments);
      const trafficNotices =
        params.name === "usage_report"
          ? undefined
          : await tools.notices?.(actor).catch(() => {
              console.error("Unable to attach MCP traffic quota notices.");
              return [];
            });
      const storageNotices =
        params.name === "usage_report"
          ? undefined
          : await tools.storageNotices?.(actor).catch(() => {
              console.error("Unable to attach MCP storage quota notices.");
              return [];
            });
      const output = {
        ...result,
        ...(trafficNotices?.length && { trafficNotices }),
        ...(storageNotices?.length && { storageNotices }),
      };
      return {
        content: [{ type: "text", text: JSON.stringify(output) }],
        structuredContent: output,
      };
    } catch (error) {
      if (error instanceof McpRateLimited) {
        throttle = error;
        return { content: [], isError: true };
      }
      throw new Error("MCP tool execution failed.");
    } finally {
      await operation.release();
    }
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    const headers = new Headers();
    for (const key of [
      "accept",
      "content-type",
      "mcp-protocol-version",
      "mcp-session-id",
    ]) {
      const value = request.headers[key];
      if (typeof value === "string") headers.set(key, value);
    }
    const result = await transport.handleRequest(
      new Request(`${panelOrigin}/mcp`, { method: "POST", headers }),
      { parsedBody: body },
    );
    if (throttle) {
      rateLimited(response, throttle, body);
      return;
    }
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(await result.text());
  } finally {
    await server.close();
  }
}
