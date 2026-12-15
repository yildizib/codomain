import {
  request,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type OutgoingHttpHeaders,
  type ServerResponse,
} from "node:http";
import { finished } from "node:stream/promises";
import { streamConfirmedTraffic } from "./confirmed-traffic-stream.js";
import { requestLanguage } from "./http-errors.js";

interface TrafficDelivery {
  confirm(id: string, bytes: bigint): Promise<boolean>;
  close(id: string, pageView: boolean): Promise<void>;
}

const botAgent =
  /(?:bot\b|crawler\b|spider\b|headlesschrome\b|facebookexternalhit\b|slurp\b|preview\b)/i;

const requestHeaders = [
  "accept",
  "accept-encoding",
  "accept-language",
  "if-match",
  "if-modified-since",
  "if-none-match",
  "if-range",
  "if-unmodified-since",
  "range",
];
const responseHeaders = [
  "cache-control",
  "content-disposition",
  "content-encoding",
  "content-length",
  "content-language",
  "content-range",
  "content-type",
  "accept-ranges",
  "etag",
  "last-modified",
  "location",
  "vary",
  "x-robots-tag",
];

export function sendTemporaryUnavailability(
  response: ServerResponse,
  acceptLanguage: string | undefined,
) {
  const language = requestLanguage(acceptLanguage);
  response.writeHead(503, {
    "cache-control": "no-store",
    "content-language": language,
    "content-type": "text/plain; charset=utf-8",
    "x-robots-tag": "noindex, nofollow",
  });
  response.end(
    language === "tr"
      ? "Site geçici olarak kullanılamıyor\n"
      : "Site temporarily unavailable\n",
  );
}

function pickHeaders(source: IncomingHttpHeaders, names: string[]) {
  const headers: OutgoingHttpHeaders = {};
  for (const name of names) {
    const value = source[name];
    if (value !== undefined) headers[name] = value;
  }
  return headers;
}

function readOrigin(
  address: { hostname: string; port: number },
  host: string,
  path: string,
  method: string,
  headers: OutgoingHttpHeaders,
  signal: AbortSignal,
) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    const upstream = request(
      {
        ...address,
        path,
        method,
        headers: { ...headers, host },
        signal,
      },
      resolve,
    );
    upstream.once("error", reject);
    upstream.setTimeout(60_000, () =>
      upstream.destroy(new Error("Customer origin timed out.")),
    );
    upstream.end();
  });
}

export async function relayCustomerDelivery(
  incoming: IncomingMessage,
  response: ServerResponse,
  traffic: TrafficDelivery | undefined,
  address = { hostname: "caddy", port: 8081 },
) {
  const host = incoming.headers["x-codomain-draft-host"];
  const path = incoming.headers["x-codomain-draft-uri"];
  const method = incoming.method;
  if (
    !traffic ||
    typeof host !== "string" ||
    typeof path !== "string" ||
    !path.startsWith("/") ||
    (method !== "GET" && method !== "HEAD")
  ) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found\n");
    return;
  }

  const lifecycle = new AbortController();
  const disconnect = () => lifecycle.abort();
  response.once("close", disconnect);
  const idleTimeout = () => response.destroy();
  response.setTimeout(60_000, idleTimeout);
  let transferId: string | undefined;
  let pageView = false;
  try {
    const origin = await readOrigin(
      address,
      host,
      path,
      method,
      pickHeaders(incoming.headers, requestHeaders),
      lifecycle.signal,
    );
    const transfer = origin.headers["x-codomain-traffic-transfer"];
    if (typeof transfer === "string") transferId = transfer;
    response.statusCode = origin.statusCode ?? 502;
    for (const [name, value] of Object.entries(
      pickHeaders(origin.headers, responseHeaders),
    ))
      if (value !== undefined) response.setHeader(name, value);

    const write = (bytes: Uint8Array) =>
      new Promise<void>((resolve, reject) => {
        lifecycle.signal.throwIfAborted();
        response.write(bytes, (error) => (error ? reject(error) : resolve()));
      });
    if (transferId && [200, 206, 404].includes(response.statusCode)) {
      const id = transferId;
      await streamConfirmedTraffic(
        origin as AsyncIterable<Uint8Array>,
        write,
        async (bytes) => {
          if (!(await traffic.confirm(id, bytes)))
            throw new Error("Traffic admission is no longer active.");
        },
      );
    } else {
      for await (const chunk of origin as AsyncIterable<Uint8Array>)
        await write(chunk);
    }
    const isHtmlPage =
      transferId !== undefined &&
      method === "GET" &&
      response.statusCode === 200 &&
      /^text\/html(?:\s*;|$)/i.test(origin.headers["content-type"] ?? "") &&
      !/^\s*attachment(?:\s*;|$)/i.test(
        origin.headers["content-disposition"] ?? "",
      ) &&
      !botAgent.test(incoming.headers["user-agent"] ?? "");
    response.end();
    if (isHtmlPage) {
      await finished(response, { cleanup: true });
      pageView = true;
    }
  } catch {
    if (!lifecycle.signal.aborted) {
      console.error("Customer delivery interrupted.");
      if (response.headersSent) response.destroy();
      else {
        for (const name of response.getHeaderNames())
          response.removeHeader(name);
        sendTemporaryUnavailability(
          response,
          incoming.headers["accept-language"],
        );
      }
    }
  } finally {
    response.off("close", disconnect);
    response.off("timeout", idleTimeout);
    lifecycle.abort();
    if (transferId) {
      try {
        await traffic.close(transferId, pageView);
      } catch {
        console.error("Could not close customer traffic admission.");
      }
    }
  }
}
