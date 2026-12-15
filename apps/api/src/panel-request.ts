import type { IncomingMessage } from "node:http";
import { panelSessionCookie } from "@codomain/contracts/rest";

export function readPanelSessionToken(
  cookie: string | undefined,
): string | undefined {
  return readCookieToken(cookie, panelSessionCookie);
}

export function readCookieToken(
  cookie: string | undefined,
  name: string,
): string | undefined {
  const prefix = `${name}=`;
  const matches = (cookie ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  if (matches.length !== 1) return;
  const token = matches[0]?.slice(prefix.length);
  if (token && /^[A-Za-z0-9_-]{1,256}$/.test(token)) return token;
}

export function isFromPanelOrigin(
  request: IncomingMessage,
  panelOrigin: string,
): boolean {
  const origin = request.headers.origin;
  return origin === undefined
    ? request.headers["sec-fetch-site"] === "same-origin"
    : origin === panelOrigin;
}
