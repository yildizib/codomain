import type { IncomingMessage, ServerResponse } from "node:http";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  adminAccessRoutes,
  adminAccountsSchema,
  adminChangeAccountSchema,
  adminCreateAccountSchema,
  adminManagementRoutes,
  adminClaimSchema,
  adminFinishSchema,
  adminLoginSchema,
  adminOtpCookie,
  adminPrepareSchema,
  adminSetupCookie,
  adminSetupRoutes,
  adminSessionCookie,
} from "@codomain/contracts/admin";
import { restPrefix } from "@codomain/contracts/rest";
import {
  notificationRetentionRoute,
  notificationRetentionSchema,
} from "@codomain/contracts/notifications";
import { adminSessionLifetimeSeconds } from "@codomain/identity/composition";
import type { AccountRuntime } from "./account-runtime.js";
import { accountRuntimeToken } from "./account.controller.js";
import { clientIP, cookie } from "./customer-login-http.js";
import { PublicHttpException } from "./http-errors.js";
import { isFromPanelOrigin, readCookieToken } from "./panel-request.js";

@Controller(restPrefix)
export class AdminController {
  constructor(
    @Inject(accountRuntimeToken)
    private readonly runtime: AccountRuntime | null,
  ) {}

  @Post(adminAccessRoutes.login)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async login(
    @Body() body: unknown,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const runtime = this.fromPanel(request);
    const parsed = adminLoginSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const result = await runtime.adminAccess.password({
      email: parsed.data.email,
      password: parsed.data.password,
      ip: clientIP(request, runtime.trustedProxy),
      ...(parsed.data.recoveryCode
        ? { recoveryCode: parsed.data.recoveryCode }
        : {}),
    });
    if (result.status === "denied") throw new UnauthorizedException();
    if (result.status === "rate-limited") {
      response.setHeader("Retry-After", String(result.retryAfter));
      throw new PublicHttpException("RATE_LIMITED", 429);
    }
    if (result.status === "otp-required") {
      response.setHeader(
        "Set-Cookie",
        cookie(adminOtpCookie, result.token, 300),
      );
    } else if (result.status === "signed-in") {
      this.setSession(response, result.token);
    }
    return { status: result.status };
  }

  @Post(adminAccessRoutes.verify)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async verify(
    @Body() body: unknown,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const runtime = this.fromPanel(request);
    const otp = readCookieToken(request.headers.cookie, adminOtpCookie);
    const parsed = adminFinishSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const session =
      otp && (await runtime.adminAccess.code(otp, parsed.data.code));
    if (!session) throw new UnauthorizedException();
    this.setSession(response, session.token);
    return {
      accepted: true,
      ...(session.recoveryCodes && { recoveryCodes: session.recoveryCodes }),
    };
  }

  @Get(adminAccessRoutes.session)
  @Header("Cache-Control", "no-store")
  async session(@Req() request: IncomingMessage) {
    const token = readCookieToken(request.headers.cookie, adminSessionCookie);
    if (!token || !(await this.runtime?.adminAccess.active(token)))
      throw new UnauthorizedException();
    return { accepted: true };
  }
  @Get(adminManagementRoutes.accounts)
  @Header("Cache-Control", "no-store")
  async listAdministrators(@Req() request: IncomingMessage) {
    const { runtime, actor } = await this.administrator(request);
    const accounts = await runtime.adminManagement.list(actor);
    if (!accounts) throw new UnauthorizedException();
    return adminAccountsSchema.parse(
      accounts.map(({ verifiedAt, disabledAt, ...account }) => ({
        ...account,
        verifiedAt: verifiedAt?.toISOString() ?? null,
        disabledAt: disabledAt?.toISOString() ?? null,
      })),
    );
  }
  @Post(adminManagementRoutes.accounts)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async addAdministrator(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = adminCreateAccountSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.adminManagement.create(actor, input.data);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "invalid") throw new BadRequestException();
    if (result === "duplicate") throw new ConflictException();
    return { accepted: true };
  }
  @Post(adminManagementRoutes.change)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async changeAdministrator(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = adminChangeAccountSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.adminManagement.change(
      actor,
      input.data.id,
      input.data.action,
    );
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "missing") throw new NotFoundException();
    if (result === "last-active") throw new ConflictException();
    return { accepted: true };
  }

  private async administrator(request: IncomingMessage, mutation = false) {
    const runtime = mutation ? this.fromPanel(request) : this.runtime;
    if (!runtime) throw new ServiceUnavailableException();
    const token = readCookieToken(request.headers.cookie, adminSessionCookie);
    const actor =
      token && (await runtime.adminAccess.authenticatedSession(token));
    if (!actor) throw new UnauthorizedException();
    return { runtime, actor, token };
  }

  @Get(notificationRetentionRoute)
  @Header("Cache-Control", "no-store")
  async readNotificationRetention(@Req() request: IncomingMessage) {
    const token = readCookieToken(request.headers.cookie, adminSessionCookie);
    const runtime = this.runtime;
    if (!token || !runtime || !(await runtime.adminAccess.active(token)))
      throw new UnauthorizedException();
    return { days: await runtime.notificationRetention() };
  }

  @Post(notificationRetentionRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async setNotificationRetention(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const runtime = this.fromPanel(request);
    const token = readCookieToken(request.headers.cookie, adminSessionCookie);
    const actor =
      token && (await runtime.adminAccess.authenticatedAdmin(token));
    if (!actor) throw new UnauthorizedException();
    const input = notificationRetentionSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    await runtime.saveNotificationRetention(actor, input.data.days);
    return input.data;
  }

  @Post(adminAccessRoutes.resend)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async resend(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const runtime = this.fromPanel(request);
    const otp = readCookieToken(request.headers.cookie, adminOtpCookie);
    if (!otp) throw new UnauthorizedException();
    const result = await runtime.adminAccess.resend(otp);
    if (result.status === "denied") throw new UnauthorizedException();
    if (result.status === "rate-limited") {
      response.setHeader("Retry-After", String(result.retryAfter));
      throw new PublicHttpException("RATE_LIMITED", 429);
    }
    response.setHeader("Set-Cookie", cookie(adminOtpCookie, otp, 300));
    return { status: result.status };
  }

  @Post(adminAccessRoutes.logout)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async logout(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const runtime = this.fromPanel(request);
    const token = readCookieToken(request.headers.cookie, adminSessionCookie);
    if (token) await runtime.adminAccess.logout(token);
    response.setHeader("Set-Cookie", cookie(adminSessionCookie, "", 0));
    return { accepted: true };
  }

  @Post(adminSetupRoutes.claim)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async claim(
    @Body() body: unknown,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const runtime = this.fromPanel(request);
    const parsed = adminClaimSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const grant = await runtime.adminBootstrap.claim(parsed.data.token);
    if (!grant) throw new UnauthorizedException();
    response.setHeader("Set-Cookie", cookie(adminSetupCookie, grant, 1800));
    return { accepted: true };
  }

  @Post(adminSetupRoutes.prepare)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async prepare(@Body() body: unknown, @Req() request: IncomingMessage) {
    const runtime = this.fromPanel(request);
    const grant = this.setupGrant(request);
    const parsed = adminPrepareSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const status = await runtime.adminSetup.prepare(grant, parsed.data);
    if (status === "invalid-input") throw new BadRequestException();
    if (status === "setup-unavailable") throw new UnauthorizedException();
    return { status };
  }

  @Post(adminSetupRoutes.finish)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async finish(
    @Body() body: unknown,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const runtime = this.fromPanel(request);
    const grant = this.setupGrant(request);
    const parsed = adminFinishSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const recoveryCodes = await runtime.adminSetup.finish(
      grant,
      parsed.data.code,
    );
    if (!recoveryCodes) throw new UnauthorizedException();
    response.setHeader("Set-Cookie", cookie(adminSetupCookie, "", 0));
    return { recoveryCodes };
  }

  private fromPanel(request: IncomingMessage) {
    if (!this.runtime) throw new ServiceUnavailableException();
    if (!isFromPanelOrigin(request, this.runtime.panelOrigin))
      throw new ForbiddenException();
    return this.runtime;
  }

  private setupGrant(request: IncomingMessage) {
    const grant = readCookieToken(request.headers.cookie, adminSetupCookie);
    if (!grant) throw new UnauthorizedException();
    return grant;
  }

  private setSession(response: ServerResponse, token: string) {
    response.setHeader("Set-Cookie", [
      cookie(adminSessionCookie, token, adminSessionLifetimeSeconds),
      cookie(adminOtpCookie, "", 0),
    ]);
  }
}
