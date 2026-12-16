import type { IncomingMessage, ServerResponse } from "node:http";
import {
  customerAnnouncementCommandSchema,
  customerAnnouncementsRoute,
} from "@codomain/contracts/announcements";
import {
  BadRequestException,
  Body,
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
  accountRoutes,
  acceptedSchema,
  addressSchema,
  consumeLinkSchema,
  customerProfileSchema,
  customerProfileUpdateSchema,
  loginSchema,
  onboardingProgressSchema,
  panelAccountSessionSchema,
  registrationSchema,
  resetSchema,
} from "@codomain/contracts/account";
import { panelSessionCookie, restPrefix } from "@codomain/contracts/rest";
import {
  customerActivityRoute,
  notificationInboxCommandSchema,
  notificationInboxRoute,
  notificationPreferenceChangeSchema,
  notificationPreferencesRoute,
} from "@codomain/contracts/notifications";
import type { ZodType } from "zod";
import type { AccountRuntime } from "./account-runtime.js";
import {
  clientIP,
  cookie,
  loginDetails,
  writeLoginResult,
} from "./customer-login-http.js";
import { PublicHttpException } from "./http-errors.js";
import { isFromPanelOrigin, readPanelSessionToken } from "./panel-request.js";
import {
  requireVerifiedPanelOwner,
  requireVerifiedPanelWrite,
} from "./verified-panel-owner.js";

export const accountRuntimeToken = Symbol("Account runtime");
const accepted = acceptedSchema.parse({ accepted: true });

function parse<Payload>(schema: ZodType<Payload>, value: unknown): Payload {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException();
  return result.data;
}

function rateLimited(response: ServerResponse, retryAfter: number): never {
  response.setHeader("Retry-After", String(retryAfter));
  throw new PublicHttpException("RATE_LIMITED", 429);
}

function panelCookie(token: string, maxAge: number): string {
  return cookie(panelSessionCookie, token, maxAge);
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
    if (!(await account.customerAccessOpen()))
      throw new ServiceUnavailableException();
    const result = await account.identity.register(
      parse(registrationSchema, body),
      clientIP(request, account.trustedProxy),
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
    if (!(await account.customerAccessOpen()))
      throw new ServiceUnavailableException();
    const { email, password, remember = false } = parse(loginSchema, body);
    const details = loginDetails(
      request,
      response,
      account.trustedProxy,
      "password",
      remember,
    );
    const result = await account.authentication.verifyCredentials(
      email,
      password,
      details.ip,
    );
    if ("failure" in result) {
      await account.recordPasswordFailure(details, result.failure);
    }
    if (result.status === "rate-limited")
      return rateLimited(response, result.retryAfter);
    if (result.status === "invalid-credentials")
      throw new UnauthorizedException();
    return writeLoginResult(
      await account.login.begin(result.account, details),
      response,
    );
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
    await account.sessions.touch(token, authenticated.session);
    response.setHeader("Cache-Control", "no-store");
    return panelAccountSessionSchema.parse({
      verified: authenticated.verified,
      csrfToken: account.sessions.csrfToken(token),
    });
  }
  @Get(accountRoutes.onboarding)
  @Header("Cache-Control", "no-store")
  async readOnboarding(@Req() request: IncomingMessage) {
    const { owner } = await requireVerifiedPanelOwner(this.runtime, request);
    return onboardingProgressSchema.parse({
      step: owner.onboardingStep,
      status: owner.onboardingStatus,
    });
  }
  @Post(accountRoutes.onboarding)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async saveOnboarding(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, owner, session } = await requireVerifiedPanelWrite(
      this.runtime,
      request,
    );
    const progress = parse(onboardingProgressSchema, body);
    if (
      !(await runtime.saveOnboarding(
        owner.id,
        session.sessionVersion,
        progress.step,
        progress.status,
      ))
    ) {
      throw new UnauthorizedException();
    }
    return progress;
  }
  @Get(accountRoutes.profile)
  @Header("Cache-Control", "no-store")
  async readProfile(@Req() request: IncomingMessage) {
    const { owner } = await requireVerifiedPanelOwner(this.runtime, request);
    return customerProfileSchema.parse({
      email: owner.email,
      language: owner.language,
    });
  }
  @Post(accountRoutes.profile)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async saveProfile(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, owner, session } = await requireVerifiedPanelWrite(
      this.runtime,
      request,
    );
    const { language } = parse(customerProfileUpdateSchema, body);
    if (
      !(await runtime.setProfileLanguage(
        owner.id,
        session.sessionVersion,
        language,
      ))
    ) {
      throw new UnauthorizedException();
    }
    return customerProfileSchema.parse({ email: owner.email, language });
  }

  @Get(customerActivityRoute)
  @Header("Cache-Control", "no-store")
  async readCustomerActivity(@Req() request: IncomingMessage) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    return runtime.customerActivity(owner.id);
  }
  @Get(customerAnnouncementsRoute)
  @Header("Cache-Control", "no-store")
  async listCustomerAnnouncements(@Req() request: IncomingMessage) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    return runtime.customerAnnouncements(owner.id, owner.language);
  }
  @Post(customerAnnouncementsRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async updateCustomerAnnouncement(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, owner } = await requireVerifiedPanelWrite(
      this.runtime,
      request,
    );
    if (
      !(await runtime.updateCustomerAnnouncement(
        owner.id,
        parse(customerAnnouncementCommandSchema, body),
        owner.language,
      ))
    ) {
      throw new NotFoundException();
    }
    return { updated: true as const };
  }
  @Get(notificationInboxRoute)
  @Header("Cache-Control", "no-store")
  async readNotificationInbox(@Req() request: IncomingMessage) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    return runtime.notificationInbox(owner.id);
  }
  @Post(notificationInboxRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async updateNotificationInbox(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, owner } = await requireVerifiedPanelWrite(
      this.runtime,
      request,
    );
    await runtime.updateNotificationInbox(
      owner.id,
      parse(notificationInboxCommandSchema, body),
    );
    return runtime.notificationInbox(owner.id);
  }
  @Get(notificationPreferencesRoute)
  @Header("Cache-Control", "no-store")
  async readNotificationPreferences(@Req() request: IncomingMessage) {
    const { runtime, owner } = await requireVerifiedPanelOwner(
      this.runtime,
      request,
    );
    return runtime.notificationPreferences(owner.id);
  }
  @Post(notificationPreferencesRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async saveNotificationPreference(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, owner } = await requireVerifiedPanelWrite(
      this.runtime,
      request,
    );
    const change = parse(notificationPreferenceChangeSchema, body);
    if (!(await runtime.saveNotificationPreference(owner.id, change))) {
      throw new ForbiddenException();
    }
    return runtime.notificationPreferences(owner.id);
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
      clientIP(request, account.trustedProxy),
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
