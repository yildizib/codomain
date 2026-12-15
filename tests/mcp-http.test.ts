import { createServer } from "node:http";
import { expect, it, vi } from "vitest";
import { handleMcpRequest } from "../apps/mcp/src/mcp-http";

it("uses authenticated Streamable HTTP and rejects insecure, foreign-origin and cookie-only requests", async () => {
  const credential = `cdm_${"a".repeat(43)}`;
  const origin = "https://localhost:8443";
  const authenticate = vi
    .fn()
    .mockResolvedValue({ accountId: "owner", tokenId: "token" });
  const server = createServer(async (request, response) => {
    const chunks: Uint8Array[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const body: unknown = chunks.length
      ? JSON.parse(Buffer.concat(chunks).toString())
      : undefined;
    await handleMcpRequest(request, response, body, authenticate, origin);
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
    ).toMatchObject({ result: { tools: [] } });
    authenticate.mockResolvedValueOnce(undefined);
    expect((await send(authorized)).status).toBe(401);
    expect(authenticate).toHaveBeenCalledTimes(4);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
