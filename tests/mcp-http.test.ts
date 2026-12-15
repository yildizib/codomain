import { createServer } from "node:http";
import { expect, it, vi } from "vitest";
import { handleMcpRequest, handleMcpUpload } from "../apps/mcp/src/mcp-http";
import { McpRateLimited } from "../apps/mcp/src/mcp-site-tools";

it("authorizes and limits raw upload bytes before invoking the transfer service", async () => {
  const token = `cdm_${"a".repeat(43)}`;
  const origin = "https://localhost:8443";
  const address = {
    siteId: crypto.randomUUID(),
    uploadId: crypto.randomUUID(),
    sha256: "a".repeat(64),
  };
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const authorize = vi.fn().mockResolvedValue(actor);
  const requestLimit = vi
    .fn()
    .mockResolvedValue({ allowed: true, remaining: 1 });
  const release = vi.fn();
  const operation = vi
    .fn()
    .mockResolvedValue({ allowed: true, remaining: 1, release });
  const receive = vi.fn(
    async (_actor, _destination, input: AsyncIterable<Buffer>) => {
      const parts: Buffer[] = [];
      for await (const part of input) parts.push(part);
      expect(Buffer.concat(parts).toString()).toBe("fixture bytes");
      return { status: "staged" as const };
    },
  );
  const server = createServer((request, response) => {
    void handleMcpUpload(
      request,
      response,
      address,
      authorize,
      origin,
      { request: requestLimit, operation },
      { receive },
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const listening = server.address();
  if (!listening || typeof listening === "string")
    throw new Error("Expected HTTP fixture port.");
  const send = (headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${listening.port}/upload`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Forwarded-Proto": "https",
        Authorization: `Bearer ${token}`,
        ...headers,
      },
      body: "fixture bytes",
    });
  try {
    expect((await send({ Authorization: "" })).status).toBe(401);
    expect((await send({ "Content-Type": "application/json" })).status).toBe(
      400,
    );
    requestLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      retryAfter: 3,
    });
    const throttled = await send();
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get("Retry-After")).toBe("3");
    expect(receive).not.toHaveBeenCalled();
    const staged = await send();
    expect(staged.status).toBe(200);
    expect(staged.headers.get("Cache-Control")).toBe("no-store");
    expect(await staged.json()).toEqual({ status: "staged" });
    expect(receive).toHaveBeenCalledExactlyOnceWith(
      actor,
      address,
      expect.anything(),
      expect.any(AbortSignal),
    );
    expect(release).toHaveBeenCalledTimes(1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

it("uses authenticated Streamable HTTP and rejects insecure, foreign-origin and cookie-only requests", async () => {
  const credential = `cdm_${"a".repeat(43)}`;
  const origin = "https://localhost:8443";
  const authenticate = vi
    .fn()
    .mockResolvedValue({ accountId: "owner", tokenId: "token" });
  const admit = vi.fn().mockResolvedValue({ allowed: true, remaining: 299 });
  const release = vi.fn();
  const operation = vi
    .fn()
    .mockResolvedValue({ allowed: true, remaining: 9, release });
  const call = vi.fn().mockResolvedValue({ sites: [] });
  const trafficNotice = {
    threshold: 100,
    scope: "pool",
    usedBytes: "100",
    limitBytes: "100",
  };
  const notices = vi.fn().mockResolvedValueOnce([trafficNotice]);
  const server = createServer(async (request, response) => {
    const chunks: Uint8Array[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const body: unknown = chunks.length
      ? JSON.parse(Buffer.concat(chunks).toString())
      : undefined;
    await handleMcpRequest(request, response, body, authenticate, origin, {
      admission: { request: admit, operation },
      call,
      notices,
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Missing HTTP fixture port");
    const initialize = {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "fixture", version: "1" },
      },
    };
    const send = (headers: Record<string, string>, body: object = initialize) =>
      fetch(`http://127.0.0.1:${address.port}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...headers,
        },
        body: JSON.stringify(body),
      });
    const tls = { "X-Forwarded-Proto": "https" };
    const authorized = {
      ...tls,
      Authorization: `Bearer ${credential}`,
      Origin: origin,
    };
    const endpoint = `http://127.0.0.1:${address.port}/mcp`;
    expect(
      (await send({ Authorization: authorized.Authorization })).status,
    ).toBe(403);
    expect(
      (await send({ ...authorized, Origin: "https://foreign.example" })).status,
    ).toBe(403);
    const denied = await send({
      ...tls,
      Cookie: "__Host-codomain-session=fixture",
    });
    expect(denied.status).toBe(401);
    expect(denied.headers.get("www-authenticate")).toBe("Bearer");
    expect(authenticate).not.toHaveBeenCalled();
    const standalone = await fetch(endpoint, { headers: authorized });
    expect(standalone.status).toBe(405);
    expect(standalone.headers.get("allow")).toBe("POST");
    const init = await send(authorized);
    expect(init.status).toBe(200);
    expect(init.headers.get("cache-control")).toBe("no-store");
    expect(await init.json()).toMatchObject({
      result: { serverInfo: { name: "Codomain" } },
    });
    expect(
      await (
        await send(authorized, { jsonrpc: "2.0", id: 2, method: "tools/list" })
      ).json(),
    ).toMatchObject({
      result: {
        tools: expect.arrayContaining([
          expect.objectContaining({ name: "site_create" }),
        ]),
      },
    });
    const toolCall = {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "sites_list", arguments: { name: "Atlas" } },
    };
    expect(await (await send(authorized, toolCall)).json()).toMatchObject({
      result: {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              sites: [],
              trafficNotices: [trafficNotice],
            }),
          },
        ],
        structuredContent: { sites: [], trafficNotices: [trafficNotice] },
      },
    });
    expect(notices).toHaveBeenCalledExactlyOnceWith({
      accountId: "owner",
      tokenId: "token",
    });
    expect(call).toHaveBeenCalledWith(
      { accountId: "owner", tokenId: "token" },
      "sites_list",
      { name: "Atlas" },
    );
    expect(release).toHaveBeenCalledOnce();
    call.mockRejectedValueOnce(new McpRateLimited(10, 0));
    const hourly = await send(authorized, toolCall);
    expect(hourly.status).toBe(429);
    expect(hourly.headers.get("retry-after")).toBe("10");
    expect(release).toHaveBeenCalledTimes(2);
    operation.mockResolvedValueOnce({
      allowed: false,
      retryAfter: 5,
      remaining: 0,
    });
    expect((await send(authorized, toolCall)).status).toBe(429);
    admit.mockResolvedValueOnce({
      allowed: false,
      retryAfter: 6,
      remaining: 0,
    });
    const quota = await send(authorized, toolCall);
    expect(quota.status).toBe(429);
    expect(quota.headers.get("retry-after")).toBe("6");
    authenticate.mockResolvedValueOnce(undefined);
    expect((await send(authorized)).status).toBe(401);
    expect(authenticate).toHaveBeenCalledTimes(8);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
