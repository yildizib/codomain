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
  acceptedSchema,
  accountRoutes,
  googleStartSchema,
  otpCodeSchema,
  otpPendingSchema,
  otpSettingsSchema,
  sessionLimitSchema,
  sessionManagementSchema,
  sessionSelectionSchema,
  signInActivitySchema,
} from "@codomain/contracts/account";
import { panelSessionCookie, restPrefix } from "@codomain/contracts/rest";
import type { GoogleIntent } from "@codomain/identity";
import type { ZodType } from "zod";
import { accountRuntimeToken } from "./account.controller.js";
import { isOwnerSuspended } from "@codomain/identity/composition";
import { writeMaintenance } from "./maintenance-http.js";
import type { AccountRuntime } from "./account-runtime.js";
import {
  clientIP,
  cookie,
  googleCookie,
  loginDetails,
  otpCookie,
  sessionGrantCookie,
  writeLoginResult,
} from "./customer-login-http.js";
import { PublicHttpException } from "./http-errors.js";
import {
  isFromPanelOrigin,
  readCookieToken,
  readPanelSessionToken,
} from "./panel-request.js";

const accepted = acceptedSchema.parse({ accepted: true });
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function parse<Payload>(schema: ZodType<Payload>, value: unknown): Payload {
  const data = schema.safeParse(value);
  if (!data.success) throw new BadRequestException();
  return data.data;
}

function loginChallenge(request: IncomingMessage) {
  const id = readCookieToken(request.headers.cookie, otpCookie);
  if (!id || !idPattern.test(id)) throw new UnauthorizedException();
  return id;
}

function loginGrant(request: IncomingMessage) {
  const token = readCookieToken(request.headers.cookie, sessionGrantCookie);
  if (!token) throw new UnauthorizedException();
  return token;
}

@Controller(restPrefix)
export class CustomerAccessController {
  constructor(
    @Inject(accountRuntimeToken)
    private readonly runtime: AccountRuntime | null,
  ) {}

  @Post(accountRoutes.googleStart)
  @HttpCode(200)
  async googleStart(
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
    @Body() body: unknown,
  ) {
    const account = this.fromPanel(request);
    if (!account.google || !(await account.customerAccessOpen()))
      throw new ServiceUnavailableException();
    const input = parse(googleStartSchema, body);
    let intent: GoogleIntent;
    if (input.kind === "link") {
      const { owner } = await this.owner(account, request, true);
      const details = loginDetails(
        request,
        response,
        account.trustedProxy,
        "password",
        false,
      );
      const proof = await account.authentication.verifyCredentials(
        owner.email,
        input.password,
        details.ip,
      );
      if ("failure" in proof)
        await account.recordPasswordFailure(details, proof.failure);
      if (proof.status === "rate-limited") {
        response.setHeader("Retry-After", String(proof.retryAfter));
        throw new PublicHttpException("RATE_LIMITED", 429);
      }
      if (
        proof.status !== "verified" ||
        proof.account.id !== owner.id ||
        proof.account.sessionVersion !== owner.sessionVersion
      ) {
        throw new UnauthorizedException();
      }
      intent = {
        kind: "link",
        ownerId: owner.id,
        credentialVersion: owner.sessionVersion,
      };
    } else {
      if (input.kind === "register") {
        const window = await account.activeMaintenance?.("registration");
        if (window) {
          writeMaintenance(window, request, response);
          return;
        }
        const admitted = await account.admitRegistration(
          clientIP(request, account.trustedProxy),
        );
        if (!admitted.allowed) {
          response.setHeader("Retry-After", String(admitted.retryAfter));
          throw new PublicHttpException("RATE_LIMITED", 429);
        }
      }
      intent = input;
    }
    const redirect = await account.google.begin(intent);
    response.setHeader(
      "Set-Cookie",
      cookie(googleCookie, redirect.browser, 600),
    );
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.end(JSON.stringify({ url: redirect.url }));
  }

  @Get(accountRoutes.googleCallback)
  async googleCallback(
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
  ) {
    const account = this.runtime;
    if (!account?.google || !(await account.customerAccessOpen()))
      throw new ServiceUnavailableException();
    const query = new URL(request.url ?? "/", account.panelOrigin).searchParams;
    const browser = readCookieToken(request.headers.cookie, googleCookie);
    const state = query.get("state");
    const code = query.get("code");
    const next = new URL("/account", account.panelOrigin);
    const fragment = new URLSearchParams({ google: "invalid" });
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Set-Cookie", cookie(googleCookie, "", 0));
    if (
      browser &&
      state &&
      code &&
      code.length <= 2048 &&
      query.getAll("state").length === 1 &&
      query.getAll("code").length === 1
    ) {
      const token = readPanelSessionToken(request.headers.cookie);
      const current = token && (await account.verifiedOwner(token));
      const result = await account.google.finish(
        state,
        browser,
        code,
        current ? current.owner : undefined,
        async () => {
          const registrationWindow =
            await account.activeMaintenance?.("registration");
          if (!registrationWindow) return true;
          writeMaintenance(registrationWindow, request, response);
          return false;
        },
      );
      if (response.writableEnded) return;
      fragment.set("google", result.status);
      if (result.status === "created" || result.status === "existing") {
        const outcome = await account.login.begin(
          result.account,
          loginDetails(
            request,
            response,
            account.trustedProxy,
            "google",
            result.remember,
          ),
        );
        if (outcome.status !== "invalid-admission") {
          writeLoginResult(outcome, response);
          fragment.set("google", outcome.status);
          if (outcome.status === "otp-required") {
            fragment.set("expiresAt", String(outcome.expiresAt));
            fragment.set("resendAt", String(outcome.resendAt));
          }
        }
      }
    }
    next.hash = fragment.toString();
    response.writeHead(303, { Location: next.href });
    response.end();
  }

  @Post(accountRoutes.otpVerify)
  @HttpCode(200)
  async verifyCode(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const account = this.fromPanel(request);
    return writeLoginResult(
      await account.login.submitCode(
        loginChallenge(request),
        parse(otpCodeSchema, body).code,
      ),
      response,
    );
  }

  @Post(accountRoutes.otpResend)
  @HttpCode(200)
  async resendCode(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const account = this.fromPanel(request);
    const id = loginChallenge(request);
    const result = await account.challenges.resend(id);
    if (result?.status === "cooldown") {
      response.setHeader("Retry-After", String(result.retryAfter));
      throw new PublicHttpException("RATE_LIMITED", 429);
    }
    if (result?.status !== "resend") throw new UnauthorizedException();
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Set-Cookie", cookie(otpCookie, id, 300));
    return otpPendingSchema.parse({
      status: "otp-required",
      expiresAt: result.challenge.codeExpiresAt,
      resendAt: result.challenge.resendAt,
    });
  }

  @Post(accountRoutes.otpSettings)
  @HttpCode(200)
  async otpSettings(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const account = this.fromPanel(request);
    const { owner } = await this.owner(account, request, true);
    const { enabled } = parse(otpSettingsSchema, body);
    if (Boolean(owner.loginOtpEnabled) === enabled) return accepted;
    if (
      !(await account.configureLoginOtp(
        owner.id,
        owner.sessionVersion,
        enabled,
      ))
    )
      throw new UnauthorizedException();
    await account.sessions.invalidateAccount(owner.id);
    response.setHeader("Set-Cookie", cookie(panelSessionCookie, "", 0));
    return accepted;
  }

  @Get(accountRoutes.sessions)
  async sessions(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const account = this.fromPanel(request);
    const { owner, token } = await this.owner(account, request);
    response.setHeader("Cache-Control", "no-store");
    return sessionManagementSchema.parse({
      sessions: await account.sessions.list(owner.id, owner.sessionVersion),
      loginOtpEnabled: owner.loginOtpEnabled === true,
      currentId: account.sessions.revocationKey(token).split(":").at(-1),
    });
  }

  @Post(accountRoutes.sessionRevoke)
  @HttpCode(200)
  async revokeSession(@Req() request: IncomingMessage, @Body() body: unknown) {
    const account = this.fromPanel(request);
    const { owner } = await this.owner(account, request, true);
    if (
      !(await account.sessions.revokeById(
        owner.id,
        parse(sessionSelectionSchema, body).id,
      ))
    ) {
      throw new ForbiddenException();
    }
    return accepted;
  }

  @Get(accountRoutes.pendingSessions)
  async pendingSessions(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const account = this.fromPanel(request);
    const owner = await account.login.pending(loginGrant(request));
    if (!owner) throw new UnauthorizedException();
    response.setHeader("Cache-Control", "no-store");
    return sessionLimitSchema.parse({
      status: "session-limit",
      sessions: await account.sessions.list(owner.id, owner.sessionVersion),
    });
  }

  @Post(accountRoutes.sessionReplace)
  @HttpCode(200)
  async replaceSession(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const account = this.fromPanel(request);
    return writeLoginResult(
      await account.login.replace(
        loginGrant(request),
        parse(sessionSelectionSchema, body).id,
      ),
      response,
    );
  }

  @Get(accountRoutes.activity)
  async activity(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const account = this.fromPanel(request);
    const { owner } = await this.owner(account, request);
    response.setHeader("Cache-Control", "no-store");
    return signInActivitySchema.parse(await account.activity.list(owner.id));
  }

  private fromPanel(request: IncomingMessage) {
    if (!this.runtime) throw new ServiceUnavailableException();
    if (!isFromPanelOrigin(request, this.runtime.panelOrigin))
      throw new ForbiddenException();
    return this.runtime;
  }

  private async owner(
    account: AccountRuntime,
    request: IncomingMessage,
    requireCsrf = false,
  ) {
    const token = readPanelSessionToken(request.headers.cookie);
    if (!token) throw new UnauthorizedException();
    const active = await account.verifiedOwner(token);
    if (!active) throw new ForbiddenException();
    const csrf = request.headers["x-csrf-token"];
    if (
      requireCsrf &&
      (active.owner.deletionDueAt ||
        isOwnerSuspended(active.owner) ||
        typeof csrf !== "string" ||
        !account.sessions.matchesCsrf(active.session, csrf))
    ) {
      throw new ForbiddenException();
    }
    return { owner: active.owner, token };
  }
}
