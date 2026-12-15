import { createHash, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import type { IncomingMessage, ServerResponse } from "node:http";
import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import { signInResponseSchema } from "@codomain/contracts/account";
import { panelSessionCookie } from "@codomain/contracts/rest";
import type { CustomerLogin } from "@codomain/identity";
import { readCookieToken } from "./panel-request.js";

export const otpCookie = "__Host-codomain-login-otp";
export const sessionGrantCookie = "__Host-codomain-session-grant";
export const googleCookie = "__Host-codomain-google";
const deviceCookie = "__Host-codomain-device";

export function cookie(name: string, value: string, maxAge: number) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function clientIP(
  request: IncomingMessage,
  trustedProxy: string | undefined,
) {
  const address = request.socket.remoteAddress;
  const forwarded = request.headers["x-codomain-client-ip"];
  if (
    trustedProxy &&
    address === trustedProxy &&
    typeof forwarded === "string" &&
    isIP(forwarded)
  )
    return forwarded;
  if (!address) throw new BadRequestException();
  return address;
}

export function loginDetails(
  request: IncomingMessage,
  response: ServerResponse,
  trustedProxy: string | undefined,
  method: "password" | "google",
  remember: boolean,
) {
  const agent = request.headers["user-agent"] ?? "";
  const device = /Android|iPhone|iPad|Mobile/i.test(agent)
    ? "Mobile"
    : "Desktop";
  const browser = agent.slice(0, 256) || "Unknown";
  const previous = readCookieToken(request.headers.cookie, deviceCookie);
  const identifier =
    previous && /^[A-Za-z0-9_-]{43}$/.test(previous)
      ? previous
      : randomBytes(32).toString("base64url");
  response.appendHeader(
    "Set-Cookie",
    cookie(deviceCookie, identifier, 90 * 86_400),
  );
  return {
    ip: clientIP(request, trustedProxy),
    browser,
    device,
    deviceKey: createHash("sha256").update(identifier).digest("hex"),
    method,
    remember,
  };
}

type LoginResult = Awaited<
  ReturnType<
    | CustomerLogin["begin"]
    | CustomerLogin["submitCode"]
    | CustomerLogin["replace"]
  >
>;

export function writeLoginResult(
  result: LoginResult,
  response: ServerResponse,
) {
  response.setHeader("Cache-Control", "no-store");
  switch (result.status) {
    case "issued":
      response.appendHeader("Set-Cookie", [
        cookie(panelSessionCookie, result.token, result.lifetime),
        cookie(otpCookie, "", 0),
        cookie(sessionGrantCookie, "", 0),
      ]);
      return signInResponseSchema.parse({
        verified: result.verified,
        csrfToken: result.csrfToken,
      });
    case "otp-required":
      response.appendHeader("Set-Cookie", cookie(otpCookie, result.id, 300));
      return signInResponseSchema.parse({
        status: result.status,
        expiresAt: result.expiresAt,
        resendAt: result.resendAt,
      });
    case "session-limit":
      response.appendHeader(
        "Set-Cookie",
        cookie(sessionGrantCookie, result.grant, 300),
      );
      return signInResponseSchema.parse({
        status: result.status,
        sessions: result.sessions,
      });
    default:
      throw new UnauthorizedException();
  }
}
