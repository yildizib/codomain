import { once } from "node:events";
import {
  createServer,
  get,
  type IncomingMessage,
  type RequestListener,
} from "node:http";
import { gzipSync } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";
import { relayCustomerDelivery } from "../apps/api/src/customer-delivery-relay";

const servers: ReturnType<typeof createServer>[] = [];
function completion() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(async (server) => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }),
  );
  vi.restoreAllMocks();
});

async function listen(handler: RequestListener) {
  const server = createServer(handler);
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Test TCP listener required.");
  return { hostname: address.address, port: address.port };
}

function read(address: Awaited<ReturnType<typeof listen>>, headers = {}) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    get(
      {
        ...address,
        headers: {
          "x-codomain-draft-host": "example.codomain.test",
          "x-codomain-draft-uri": "/file?query",
          ...headers,
        },
      },
      resolve,
    ).on("error", reject);
  });
}

async function collect(response: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of response as AsyncIterable<Buffer>)
    chunks.push(chunk);
  return Buffer.concat(chunks);
}

it("confirms the encoded body, preserving public content headers and stripping internal metadata", async () => {
  const encoded = gzipSync("example".repeat(4000));
  const origin = await listen((request, response) => {
    expect(request.url).toBe("/file?query");
    expect(request.headers.host).toBe("example.codomain.test");
    expect(request.headers["accept-encoding"]).toBe("gzip");
    expect(request.headers.authorization).toBeUndefined();
    response.writeHead(200, {
      "content-encoding": "gzip",
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=31536000, immutable",
      "x-codomain-traffic-transfer": "transfer",
    });
    response.end(encoded);
  });
  const closed = completion();
  const traffic = {
    confirm: vi.fn().mockResolvedValue(true),
    close: vi.fn(async () => closed.resolve()),
  };
  const relay = await listen((request, response) => {
    void relayCustomerDelivery(request, response, traffic, origin);
  });
  const response = await read(relay, {
    "accept-encoding": "gzip",
    authorization: "Bearer should-not-be-forwarded",
  });
  expect(response.statusCode).toBe(200);
  expect(response.headers).toMatchObject({
    "content-encoding": "gzip",
    "cache-control": "public, max-age=31536000, immutable",
  });
  expect(response.headers["x-codomain-traffic-transfer"]).toBeUndefined();
  expect(await collect(response)).toEqual(encoded);
  await closed.promise;
  expect(traffic.confirm.mock.calls).toEqual([
    ["transfer", BigInt(encoded.length)],
  ]);
  expect(traffic.close).toHaveBeenCalledWith("transfer", true);
});

it("cancels the origin when the downstream closes and keeps confirmed progress", async () => {
  const originClosed = completion();
  const origin = await listen((_request, response) => {
    response.writeHead(200, {
      "content-type": "text/html",
      "x-codomain-traffic-transfer": "partial",
    });
    response.write(Buffer.from("abcdefgh"));
    response.once("close", () => originClosed.resolve());
  });
  const confirmed = completion();
  const closed = completion();
  const traffic = {
    confirm: vi.fn(async () => {
      confirmed.resolve();
      return true;
    }),
    close: vi.fn(async () => closed.resolve()),
  };
  const relay = await listen((request, response) => {
    void relayCustomerDelivery(request, response, traffic, origin);
  });
  const response = await read(relay);
  response.on("data", () => {});
  await confirmed.promise;
  response.destroy();
  await Promise.all([originClosed.promise, closed.promise]);
  expect(traffic.confirm.mock.calls).toEqual([["partial", 8n]]);
  expect(traffic.close).toHaveBeenCalledWith("partial", false);
});

it("relays unmetered responses and fails closed if the origin becomes unavailable", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const origin = await listen((request, response) => {
    if (request.headers["if-none-match"]) {
      response.writeHead(304).end();
      return;
    }
    response.destroy();
  });
  const traffic = { confirm: vi.fn(), close: vi.fn() };
  const relay = await listen((request, response) => {
    void relayCustomerDelivery(request, response, traffic, origin);
  });
  const unchanged = await read(relay, { "if-none-match": '"digest"' });
  expect(unchanged.statusCode).toBe(304);
  expect(await collect(unchanged)).toHaveLength(0);
  const failure = await read(relay, { "accept-language": "tr" });
  expect(failure.statusCode).toBe(503);
  expect(failure.headers["content-language"]).toBe("tr");
  expect((await collect(failure)).toString()).toBe(
    "Site geçici olarak kullanılamıyor\n",
  );
  expect(traffic.confirm).not.toHaveBeenCalled();
  expect(traffic.close).not.toHaveBeenCalled();
});
