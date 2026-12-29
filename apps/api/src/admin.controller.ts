import type { IncomingMessage, ServerResponse } from "node:http";
import { addAbortSignal, Readable } from "node:stream";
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
  Param,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  StreamableFile,
  UnauthorizedException,
} from "@nestjs/common";
import {
  adminAuditQuerySchema,
  adminAuditRoute,
  adminCustomerRoute,
  adminCustomersQuerySchema,
  adminCustomersRoute,
  adminTrafficTopUpRoute,
  adminTrafficTopUpSchema,
  adminAccessRoutes,
  adminAccountsSchema,
  adminChangeAccountSchema,
  adminCreateAccountSchema,
  adminManagementRoutes,
  adminSupportBeginSchema,
  adminSupportConfirmSchema,
  adminSupportFileQuerySchema,
  adminSupportRoutes,
  adminSupportSessionSchema,
  adminSupportSiteSchema,
  adminSuspensionsRoute,
  adminSuspensionSchema,
  adminExportRestrictionRoute,
  adminExportRestrictionSchema,
  adminLimitRoute,
  adminLimitSchema,
  adminActionRoutes,
  adminActionBeginSchema,
  adminActionConfirmSchema,
  adminRestoreApplyRequestSchema,
  adminRestoreApplyRoute,
  adminRestorePreviewRequestSchema,
  adminRestorePreviewRoute,
  adminRestoreStatusRequestSchema,
  adminRestoreStatusRoute,
  adminClaimSchema,
  adminFinishSchema,
  adminLoginSchema,
  adminOtpCookie,
  adminPrepareSchema,
  adminSetupCookie,
  adminSetupRoutes,
  adminSessionCookie,
  adminSmtpRoute,
  adminSmtpSettingsSchema,
} from "@codomain/contracts/admin";
import { restPrefix } from "@codomain/contracts/rest";
import {
  adminAnnouncementRoutes,
  announcementAudienceSchema,
  announcementDraftCommandSchema,
  announcementManagementSchema,
  announcementReportInputSchema,
  announcementScheduleSchema,
  announcementVersionsInputSchema,
} from "@codomain/contracts/announcements";
import {
  mailDeliveryPolicyRoute,
  mailSubmissionHistoryRoute,
  mailDeliveryPolicySchema,
  mailTemplateInputSchema,
  mailTemplateRoutes,
  quotaMailHistoryRoute,
  quotaMailResendRoute,
  quotaMailResendSchema,
} from "@codomain/contracts/mail-delivery";
import { previewAccountLinkTemplate } from "@codomain/communications/composition";
import { operatorHealthRoute } from "@codomain/contracts/operator-health";
import {
  maintenanceCommandSchema,
  maintenanceRoute,
} from "@codomain/contracts/maintenance";
import { z } from "zod";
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
import {
  inspectSupportSite,
  listSupportSites,
  readSupportFile,
} from "./admin-support.js";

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

  @Post(adminSmtpRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async replaceSmtp(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = adminSmtpSettingsSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.replaceSmtp(actor, input.data);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "conflict") throw new ConflictException();
    if (result === "test-failed") throw new ServiceUnavailableException();
    return { status: "changed" };
  }

  @Get(mailDeliveryPolicyRoute)
  @Header("Cache-Control", "no-store")
  async readMailPolicy(@Req() request: IncomingMessage) {
    const { runtime } = await this.administrator(request);
    return runtime.mailDeliveryPolicy();
  }

  @Post(mailDeliveryPolicyRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async changeMailPolicy(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = mailDeliveryPolicySchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    if (!(await runtime.changeMailDeliveryPolicy(actor, input.data)))
      throw new UnauthorizedException();
    return input.data;
  }

  @Get(quotaMailHistoryRoute)
  @Header("Cache-Control", "no-store")
  async readQuotaMailHistory(@Req() request: IncomingMessage) {
    const { runtime } = await this.administrator(request);
    return runtime.quotaMailHistory();
  }

  @Get(mailSubmissionHistoryRoute)
  @Header("Cache-Control", "no-store")
  async readMailSubmissionHistory(@Req() request: IncomingMessage) {
    const { runtime } = await this.administrator(request);
    return runtime.mailSubmissionHistory();
  }
  @Get(adminAnnouncementRoutes.drafts)
  @Header("Cache-Control", "no-store")
  async listAnnouncementDrafts(@Req() request: IncomingMessage) {
    const { runtime } = await this.administrator(request);
    return runtime.announcementDrafts();
  }
  @Post(adminAnnouncementRoutes.drafts)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async saveAnnouncementDraft(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = announcementDraftCommandSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.saveAnnouncementDraft(actor, input.data);
    if (!result) throw new UnauthorizedException();
    if (result.status === "missing") throw new NotFoundException();
    if (result.status === "conflict") throw new ConflictException();
    return result.draft;
  }
  @Post(adminAnnouncementRoutes.versions)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async listAnnouncementVersions(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime } = await this.administrator(request, true);
    const input = announcementVersionsInputSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return runtime.announcementVersions(input.data.id, input.data.before);
  }
  @Post(adminAnnouncementRoutes.audience)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async previewAnnouncementAudience(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime } = await this.administrator(request, true);
    const input = announcementAudienceSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return runtime.announcementAudience(input.data);
  }
  @Post(adminAnnouncementRoutes.schedule)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async scheduleAnnouncement(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = announcementScheduleSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.scheduleAnnouncement(actor, input.data);
    if (!result) throw new UnauthorizedException();
    if (result.status === "missing") throw new NotFoundException();
    if (result.status === "conflict") throw new ConflictException();
    if (result.status === "expired") throw new BadRequestException();
    return result.schedule;
  }
  @Post(adminAnnouncementRoutes.manage)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async manageAnnouncement(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = announcementManagementSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.manageAnnouncement(actor, input.data);
    if (!result) throw new UnauthorizedException();
    if (result.status === "missing") throw new NotFoundException();
    if (result.status === "conflict") throw new ConflictException();
    return { affected: result.affected };
  }
  @Post(adminAnnouncementRoutes.report)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async readAnnouncementReport(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime } = await this.administrator(request, true);
    const input = announcementReportInputSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const report = await runtime.announcementReport(input.data.id);
    if (!report) throw new NotFoundException();
    return report;
  }
  @Get(adminAnnouncementRoutes.csv)
  @Header("Cache-Control", "no-store")
  async downloadAnnouncementCsv(
    @Req() request: IncomingMessage,
    @Query("id") id: unknown,
  ) {
    const { runtime } = await this.administrator(request);
    const input = announcementReportInputSchema.safeParse({ id });
    if (!input.success) throw new BadRequestException();
    const csv = await runtime.announcementCsv(input.data.id);
    if (!csv) throw new NotFoundException();
    return new StreamableFile(Readable.from(csv), {
      type: "text/csv; charset=utf-8",
      disposition: `attachment; filename="announcement-${input.data.id}.csv"`,
    });
  }
  @Post(mailTemplateRoutes.preview)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async previewMailTemplate(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    await this.administrator(request, true);
    const input = mailTemplateInputSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return previewAccountLinkTemplate(input.data);
  }
  @Post(mailTemplateRoutes.test)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async sendMailTemplateTest(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = mailTemplateInputSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const status = await runtime.sendMailTemplateTest(actor, input.data);
    if (status === "unauthorized") throw new UnauthorizedException();
    return { status };
  }

  @Post(quotaMailResendRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async resendQuotaMail(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = quotaMailResendSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.resendQuotaMail(actor, input.data.ids);
    if (!result) throw new UnauthorizedException();
    return result;
  }

  @Post(adminSuspensionsRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async changeSuspension(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = adminSuspensionSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.changeSuspension(actor, input.data);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "not-found") throw new NotFoundException();
    if (result === "invalid") throw new BadRequestException();
    return { accepted: true };
  }

  @Post(adminExportRestrictionRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async changeExportRestriction(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = adminExportRestrictionSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.changeExportRestriction(actor, input.data);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "not-found") throw new NotFoundException();
    return { accepted: true };
  }
  @Get(operatorHealthRoute)
  @Header("Cache-Control", "no-store")
  async health(@Req() request: IncomingMessage) {
    const { runtime } = await this.administrator(request);
    return runtime.operatorHealth();
  }
  @Post(maintenanceRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async maintenance(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = maintenanceCommandSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.changeMaintenance(actor, input.data);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "invalid") throw new BadRequestException();
    return { accepted: true };
  }
  @Get(adminCustomersRoute)
  @Header("Cache-Control", "no-store")
  async listCustomers(
    @Req() request: IncomingMessage,
    @Query() query: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request);
    const input = adminCustomersQuerySchema.safeParse(query);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.listAdminCustomers(actor, input.data);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "invalid") throw new BadRequestException();
    return result;
  }
  @Get(adminCustomerRoute)
  @Header("Cache-Control", "no-store")
  async readCustomer(
    @Req() request: IncomingMessage,
    @Param("accountId") accountId: string,
  ) {
    const { runtime, actor } = await this.administrator(request);
    if (!z.uuid().safeParse(accountId).success) throw new NotFoundException();
    const result = await runtime.readAdminCustomer(actor, accountId);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "not-found") throw new NotFoundException();
    return result;
  }
  @Get(adminAuditRoute)
  @Header("Cache-Control", "no-store")
  async listAudit(@Req() request: IncomingMessage, @Query() query: unknown) {
    const { runtime, actor } = await this.administrator(request);
    const input = adminAuditQuerySchema.safeParse(query);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.listAdminAudit(actor, input.data);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "invalid") throw new BadRequestException();
    return result;
  }
  @Post(adminTrafficTopUpRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async grantTrafficTopUp(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
  ) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = adminTrafficTopUpSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.grantAdminTrafficTopUp(actor, input.data);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "not-found") throw new NotFoundException();
    if (result === "conflict") throw new ConflictException();
    return result;
  }
  @Post(adminLimitRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async changeLimit(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = adminLimitSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.changeAdminLimit(actor, input.data);
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "not-found") throw new NotFoundException();
    return { accepted: true };
  }
  @Post(adminRestorePreviewRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async restorePreview(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime } = await this.administrator(request, true);
    const input = adminRestorePreviewRequestSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const preview = await runtime.findAdminRestorePreview(
      input.data.previewSha256,
    );
    if (!preview) throw new NotFoundException();
    return preview;
  }
  @Post(adminRestoreApplyRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async applyRestore(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, actor, token } = await this.administrator(request, true);
    const input = adminRestoreApplyRequestSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.requestAdminRestore(
      { ...actor, token },
      input.data,
    );
    if (result === "unauthorized") throw new UnauthorizedException();
    if (result === "unavailable") throw new ConflictException();
    return { status: result };
  }
  @Post(adminRestoreStatusRoute)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async restoreStatus(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, actor } = await this.administrator(request, true);
    const input = adminRestoreStatusRequestSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return runtime.readAdminRestoreStatus(actor.adminId, input.data.requestId);
  }
  @Post(adminActionRoutes.begin)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async beginAction(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    const { runtime, actor, token } = await this.administrator(request, true);
    const input = adminActionBeginSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const { command, password } = input.data;
    const result = await runtime.beginAdminAction(
      { ...actor, token },
      command,
      password,
      clientIP(request, runtime.trustedProxy),
    );
    if (result.status === "denied") throw new UnauthorizedException();
    if (result.status === "mail-unavailable")
      throw new ServiceUnavailableException();
    if (result.status === "rate-limited") {
      response.setHeader("Retry-After", String(result.retryAfter));
      throw new PublicHttpException("RATE_LIMITED", 429);
    }
    return {
      challengeId: result.challengeId,
      expiresAt: result.expiresAt.toISOString(),
    };
  }
  @Post(adminActionRoutes.confirm)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async confirmAction(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, actor, token } = await this.administrator(request, true);
    const input = adminActionConfirmSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const { command, challengeId, code } = input.data;
    const result = await runtime.confirmAdminAction(
      { ...actor, token },
      command,
      challengeId,
      code,
    );
    if (!result) throw new UnauthorizedException();
    if (result === "not-found") throw new NotFoundException();
    if (result === "conflict") throw new ConflictException();
    if (typeof result === "object")
      return {
        accepted: true,
        restoreAuthorization: {
          id: result.id,
          expiresAt: result.expiresAt.toISOString(),
        },
      };
    return { accepted: true };
  }
  @Post(adminSupportRoutes.begin)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async beginSupport(
    @Req() request: IncomingMessage,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { runtime, actor, token } = await this.administrator(request, true);
    const input = adminSupportBeginSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.adminSupport.begin(
      { ...actor, token },
      input.data,
    );
    if (result.status === "denied") throw new UnauthorizedException();
    if (result.status === "missing") throw new NotFoundException();
    if (result.status === "active") throw new ConflictException();
    if (result.status === "mail-unavailable")
      throw new ServiceUnavailableException();
    if (result.status === "cooldown") {
      response.setHeader(
        "Retry-After",
        String(
          Math.max(
            1,
            Math.ceil((result.retryAt.getTime() - Date.now()) / 1000),
          ),
        ),
      );
      throw new PublicHttpException("RATE_LIMITED", 429);
    }
    return {
      challengeId: result.challengeId,
      expiresAt: result.expiresAt.toISOString(),
    };
  }

  @Post(adminSupportRoutes.confirm)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async confirmSupport(@Req() request: IncomingMessage, @Body() body: unknown) {
    const { runtime, actor, token } = await this.administrator(request, true);
    const input = adminSupportConfirmSchema.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const result = await runtime.adminSupport.confirm(
      { ...actor, token },
      input.data.challengeId,
      input.data.code,
    );
    if (!result) throw new UnauthorizedException();
    return { expiresAt: result.expiresAt.toISOString() };
  }

  @Get(adminSupportRoutes.session)
  @Header("Cache-Control", "no-store")
  async supportSession(@Req() request: IncomingMessage) {
    const { runtime, actor, token } = await this.administrator(request);
    const grant = await runtime.adminSupport.use(
      { ...actor, token },
      listSupportSites,
    );
    if (!grant) throw new NotFoundException();
    return adminSupportSessionSchema.parse({
      expiresAt: grant.expiresAt.toISOString(),
      sites: grant.result,
    });
  }

  @Get(adminSupportRoutes.site)
  @Header("Cache-Control", "no-store")
  async supportSite(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
  ) {
    const { runtime, actor, token } = await this.administrator(request);
    if (!z.uuid().safeParse(siteId).success) throw new NotFoundException();
    const grant = await runtime.adminSupport.use(
      { ...actor, token },
      (manager, accountId) => inspectSupportSite(manager, accountId, siteId),
      siteId,
    );
    if (!grant?.result) throw new NotFoundException();
    return adminSupportSiteSchema.parse({
      expiresAt: grant.expiresAt.toISOString(),
      ...grant.result,
    });
  }

  @Get(adminSupportRoutes.file)
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async supportFile(
    @Req() request: IncomingMessage,
    @Param("siteId") siteId: string,
    @Query() query: unknown,
  ) {
    const { runtime, actor, token } = await this.administrator(request);
    const input = adminSupportFileQuerySchema.safeParse(query);
    if (!input.success || !z.uuid().safeParse(siteId).success)
      throw new NotFoundException();
    const grant = await runtime.adminSupport.use(
      { ...actor, token },
      async (manager, accountId) => {
        const file = await readSupportFile(
          manager,
          accountId,
          siteId,
          input.data,
        );
        return file && { accountId, sha256: file.sha256 };
      },
      siteId,
    );
    if (!grant?.result) throw new NotFoundException();
    const remaining = grant.expiresAt.getTime() - Date.now();
    if (remaining <= 0) throw new NotFoundException();
    return new StreamableFile(
      addAbortSignal(
        AbortSignal.timeout(remaining),
        runtime.streamSupportFile(grant.result.accountId, grant.result.sha256),
      ),
      {
        type: "application/octet-stream",
        disposition: 'attachment; filename="support-file"',
      },
    );
  }

  @Post(adminSupportRoutes.end)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async endSupport(@Req() request: IncomingMessage) {
    const { runtime, actor, token } = await this.administrator(request, true);
    await runtime.adminSupport.end({ ...actor, token });
    return { accepted: true };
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
    if (token) {
      const actor = await runtime.adminAccess.authenticatedSession(token);
      await runtime.adminAccess.logout(token);
      if (actor) await runtime.adminSupport.end({ ...actor, token });
    }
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
