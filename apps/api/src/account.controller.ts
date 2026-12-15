import { isIP } from "node:net";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  accountRoutes,
  acceptedSchema,
  addressSchema,
  consumeLinkSchema,
  loginSchema,
  panelAccountSessionSchema,
  registrationSchema,
  resetSchema,
} from "@codomain/contracts/account";
import { panelSessionCookie, restPrefix } from "@codomain/contracts/rest";
import { panelSessionLifetimeSeconds } from "@codomain/identity/composition";
import type { ZodType } from "zod";
import type { AccountRuntime } from "./account-runtime.js";
import { PublicHttpException } from "./http-errors.js";
import { isFromPanelOrigin, readPanelSessionToken } from "./panel-request.js";

export const accountRuntimeToken = Symbol("Account runtime");
const accepted = acceptedSchema.parse({ accepted: true });

function parse<Payload>(schema: ZodType<Payload>, value: unknown): Payload {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException();
  return result.data;
}

function ipAddress(
  request: IncomingMessage,
  trustedProxy: string | undefined,
): string {
  const address = request.socket.remoteAddress;
  const forwarded = request.headers["x-codomain-client-ip"];
  if (
    trustedProxy &&
    address === trustedProxy &&
    typeof forwarded === "string" &&
    isIP(forwarded)
  ) {
    return forwarded;
  }
  if (!address) throw new BadRequestException();
  return address;
}

function rateLimited(response: ServerResponse, retryAfter: number): never {
  response.setHeader("Retry-After", String(retryAfter));
  throw new PublicHttpException("RATE_LIMITED", 429);
}

function panelCookie(token: string, maxAge: number): string {
  return `${panelSessionCookie}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

@Controller(restPrefix)
export class AccountController {
  constructor(
    @Inject(accountRuntimeToken)
    private readonly runtime: AccountRuntime | null,
  ) {}

  @Get(accountRoutes.policies)
  policies() {
    if (!this.runtime) throw new ServiceUnavailableException();
    return this.runtime.policies;
  }

  @Post(accountRoutes.register)
  @HttpCode(200)
  async register(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const account = this.fromPanel(request);
    const result = await account.identity.register(
      parse(registrationSchema, body),
      ipAddress(request, account.trustedProxy),
    );
    switch (result.status) {
      case "rate-limited":
        return rateLimited(response, result.retryAfter);
      case "invalid-email":
        throw new PublicHttpException("INVALID_EMAIL", 400);
      case "invalid-password":
        throw new PublicHttpException("INVALID_PASSWORD", 400);
      case "policies-required":
        throw new PublicHttpException("POLICIES_REQUIRED", 400);
      case "registered":
        return accepted;
    }
  }

  @Post(accountRoutes.resend)
  @HttpCode(200)
  resend(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    return this.requestLink("verify-email", request, response, body);
  }

  @Post(accountRoutes.resetRequest)
  @HttpCode(200)
  resetRequest(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    return this.requestLink("reset-password", request, response, body);
  }

  @Post(accountRoutes.verify)
  @HttpCode(200)
  async verify(@Req() request: IncomingMessage, @Body() body: unknown) {
    const account = this.fromPanel(request);
    if (
      !(await account.identity.verifyEmail(
        parse(consumeLinkSchema, body).token,
      ))
    ) {
      throw new PublicHttpException("INVALID_LINK", 400);
    }
    return accepted;
  }

  @Post(accountRoutes.reset)
  @HttpCode(200)
  async reset(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const account = this.fromPanel(request);
    const { password, token } = parse(resetSchema, body);
    const result = await account.identity.resetPassword(token, password);
    if (result.status === "invalid-password")
      throw new PublicHttpException("INVALID_PASSWORD", 400);
    if (result.status === "invalid-link")
      throw new PublicHttpException("INVALID_LINK", 400);
    await account.sessions.invalidateAccount(result.accountId);
    response.setHeader("Set-Cookie", panelCookie("", 0));
    return accepted;
  }

  @Post(accountRoutes.login)
  @HttpCode(200)
  async login(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const account = this.fromPanel(request);
    const { email, password } = parse(loginSchema, body);
    const result = await account.authentication.signIn(
      email,
      password,
      ipAddress(request, account.trustedProxy),
    );
    if (result.status === "rate-limited")
      return rateLimited(response, result.retryAfter);
    if (result.status === "invalid-credentials")
      throw new UnauthorizedException();
    response.setHeader(
      "Set-Cookie",
      panelCookie(result.token, panelSessionLifetimeSeconds),
    );
    response.setHeader("Cache-Control", "no-store");
    return panelAccountSessionSchema.parse({
      verified: result.verified,
      csrfToken: result.csrfToken,
    });
  }

  @Post(accountRoutes.logout)
  @HttpCode(200)
  async logout(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const account = this.fromPanel(request);
    const token = readPanelSessionToken(request.headers.cookie);
    if (!token) throw new UnauthorizedException();
    const csrf = request.headers["x-csrf-token"];
    if (
      typeof csrf !== "string" ||
      !(await account.authentication.signOut(token, csrf))
    )
      throw new ForbiddenException();
    response.setHeader("Set-Cookie", panelCookie("", 0));
    return accepted;
  }

  @Get(accountRoutes.session)
  async session(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const account = this.fromPanel(request);
    const token = readPanelSessionToken(request.headers.cookie);
    if (!token) throw new UnauthorizedException();
    const authenticated = await account.authentication.read(token);
    if (!authenticated) throw new UnauthorizedException();
    response.setHeader("Cache-Control", "no-store");
    return panelAccountSessionSchema.parse({
      verified: authenticated.verified,
      csrfToken: account.sessions.csrfToken(token),
    });
  }

  private async requestLink(
    purpose: "verify-email" | "reset-password",
    request: IncomingMessage,
    response: ServerResponse,
    body: unknown,
  ) {
    const account = this.fromPanel(request);
    const result = await account.identity.requestLink(
      purpose,
      parse(addressSchema, body).email,
      ipAddress(request, account.trustedProxy),
    );
    if (result.status === "rate-limited")
      return rateLimited(response, result.retryAfter);
    return accepted;
  }

  private fromPanel(request: IncomingMessage): AccountRuntime {
    if (!this.runtime) throw new ServiceUnavailableException();
    if (!isFromPanelOrigin(request, this.runtime.panelOrigin))
      throw new ForbiddenException();
    return this.runtime;
  }
}
