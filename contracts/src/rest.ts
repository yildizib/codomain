import { z } from "zod";
import {
  adminAnnouncementRoutes,
  announcementAudiencePreviewSchema,
  announcementAudienceSchema,
  announcementDraftCommandSchema,
  announcementDraftListSchema,
  announcementDraftSchema,
  announcementManagementResultSchema,
  announcementManagementSchema,
  announcementReportInputSchema,
  announcementReportSchema,
  announcementScheduleSchema,
  announcementScheduledSchema,
  announcementVersionsInputSchema,
  customerAnnouncementCommandSchema,
  customerAnnouncementsRoute,
  customerAnnouncementsSchema,
} from "./announcements.ts";
import { maintenanceCommandSchema, maintenanceRoute } from "./maintenance.ts";
import {
  mailDeliveryPolicyRoute,
  mailDeliveryPolicySchema,
  mailSubmissionHistoryRoute,
  mailSubmissionHistorySchema,
  mailTemplateInputSchema,
  mailTemplatePreviewSchema,
  mailTemplateRoutes,
  mailTemplateTestResultSchema,
  quotaMailHistoryRoute,
  quotaMailHistorySchema,
  quotaMailResendRoute,
  quotaMailResendResultSchema,
  quotaMailResendSchema,
} from "./mail-delivery.ts";
import {
  operatorHealthRoute,
  operatorHealthSchema,
} from "./operator-health.ts";
import {
  beginOwnerDeletionSchema,
  confirmOwnerDeletionSchema,
  ownerActionChallengeSchema,
  ownerExportCodeSchema,
  ownerExportRequestSchema,
  ownerExportSchema,
  ownerExportsSchema,
  ownerPrivacyRoutes,
  ownerPrivacyStatusSchema,
} from "./privacy.ts";
import {
  customerActivityRoute,
  customerActivitySchema,
  notificationInboxCommandSchema,
  notificationInboxRoute,
  notificationInboxSchema,
  notificationPreferenceChangeSchema,
  notificationPreferencesRoute,
  notificationPreferencesSchema,
  notificationRetentionRoute,
  notificationRetentionSchema,
} from "./notifications.ts";
import {
  draftRoutingResultSchema,
  draftRoutingRoute,
  draftRoutingSchema,
  mcpOperationHistorySchema,
  mcpOperationsRoute,
} from "./mcp-sites.ts";
import {
  mcpCredentialCommandSchema,
  mcpCredentialListSchema,
  mcpCredentialResultSchema,
  mcpCredentialsRoute,
} from "./mcp-credentials.ts";
import {
  adminAccessRoutes,
  adminAccountsSchema,
  adminChangeAccountSchema,
  adminCreateAccountSchema,
  adminManagementRoutes,
  adminSupportBeginSchema,
  adminSupportChallengeSchema,
  adminSupportConfirmSchema,
  adminSupportGrantedSchema,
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
  adminActionResultSchema,
  adminRestoreApplyRequestSchema,
  adminRestoreApplyRoute,
  adminRestorePreviewRequestSchema,
  adminRestorePreviewRoute,
  adminRestorePreviewSchema,
  adminRestoreStatusRequestSchema,
  adminRestoreStatusRoute,
  adminRestoreStatusSchema,
  adminClaimSchema,
  adminFinishSchema,
  adminLoginResultSchema,
  adminLoginSchema,
  adminPrepareResultSchema,
  adminPrepareSchema,
  adminSmtpRoute,
  adminSmtpSettingsSchema,
  adminRecoveryResultSchema,
  adminVerifyResultSchema,
  adminSetupRoutes,
  adminAuditQuerySchema,
  adminAuditRoute,
  adminAuditSchema,
  adminCustomerRoute,
  adminCustomerSchema,
  adminCustomersQuerySchema,
  adminCustomersRoute,
  adminCustomersSchema,
  adminTrafficTopUpResultSchema,
  adminTrafficTopUpRoute,
  adminTrafficTopUpSchema,
} from "./admin.ts";
import {
  acceptedSchema,
  accountRoutes,
  addressSchema,
  consumeLinkSchema,
  customerProfileSchema,
  customerProfileUpdateSchema,
  googleRedirectSchema,
  googleStartSchema,
  loginSchema,
  onboardingProgressSchema,
  otpCodeSchema,
  otpPendingSchema,
  otpSettingsSchema,
  panelAccountSessionSchema,
  policyVersionsSchema,
  registrationSchema,
  resetSchema,
  sessionLimitSchema,
  sessionManagementSchema,
  sessionSelectionSchema,
  signInResponseSchema,
  signInActivitySchema,
} from "./account.ts";
import {
  createSiteResultSchema,
  createSiteRoute,
  createSiteSchema,
  siteRequestKeySchema,
  createSiteHeaders,
  siteCatalogSchema,
  siteLifecycleRoute,
  siteLifecycleResultSchema,
  siteLifecycleSchema,
  siteDraftLeaseRoute,
  siteDraftLeaseSchema,
  releaseDraftLeaseSchema,
  releaseDraftLeaseResultSchema,
  siteVersionsRoute,
  siteVersionsSchema,
  versionLifecycleSchema,
  versionLifecycleResultSchema,
  siteDraftResetRoute,
  draftResetSchema,
  draftResetResultSchema,
  publicationResultSchema,
  publicationSchema,
  sitePublicationRoute,
  siteIndexingRoute,
  siteIndexingSchema,
  usageReportRoute,
  storageUseRoute,
  storageUseSchema,
  usageReportQuerySchema,
  usageReportSchema,
} from "./sites.ts";
import {
  seoQueuedSchema,
  seoRequestSchema,
  seoStatusSchema,
  siteSeoRoute,
} from "./seo.ts";

export const restPrefix = "api/v1";
export const serviceStatusRoute = "status";
export const openApiRoute = "openapi.json";
export const panelEventsRoute = "events";
export const panelSessionCookie = "__Host-codomain-session";
const sitePathParameter = {
  name: "siteId",
  in: "path",
  required: true,
  schema: z.toJSONSchema(z.uuid()),
} as const;
const mutationHeaderParameter = {
  name: createSiteHeaders.requestKey,
  in: "header",
  required: true,
  schema: z.toJSONSchema(siteRequestKeySchema),
} as const;

export const restErrorCodeSchema = z.enum([
  "INVALID_INPUT",
  "AUTH_REQUIRED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "UNAVAILABLE",
  "INTERNAL_ERROR",
  "INVALID_EMAIL",
  "INVALID_PASSWORD",
  "POLICIES_REQUIRED",
  "INVALID_LINK",
]);
export type RestErrorCode = z.infer<typeof restErrorCodeSchema>;

export const restErrorSchema = z.strictObject({
  code: restErrorCodeSchema,
  message: z.string(),
  requestId: z.uuid(),
});

export const eventCursorSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const panelEventSchema = z.strictObject({
  id: eventCursorSchema,
  kind: z.enum(["notifications.changed", "jobs.changed", "refresh"]),
});

export const serviceStatusSchema = z.strictObject({
  status: z.literal("ok"),
});

function errorResponse(description: string) {
  return {
    description,
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/RestError" },
      },
    },
  };
}

function accountOperation(
  operationId: string,
  summary: string,
  result: z.ZodType,
  body?: z.ZodType,
) {
  return {
    operationId,
    summary,
    ...(body
      ? {
          requestBody: {
            required: true,
            content: { "application/json": { schema: z.toJSONSchema(body) } },
          },
        }
      : {}),
    responses: {
      "200": {
        description: "Account interface response",
        content: {
          "application/json": { schema: z.toJSONSchema(result) },
        },
      },
      default: errorResponse("The account operation could not be completed"),
    },
  };
}

function queryParameters(schema: z.ZodObject) {
  return Object.entries(schema.shape).map(([name, field]) => ({
    name,
    in: "query",
    required: !field.isOptional(),
    schema: z.toJSONSchema(
      field instanceof z.ZodOptional ? field.unwrap() : field,
    ),
  }));
}

const panelCsrfHeaderParameter = {
  name: "X-CSRF-Token",
  in: "header",
  required: true,
  schema: { type: "string" },
} as const;

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "Codomain REST API",
    version: "1.0.0",
  },
  paths: {
    [`/${restPrefix}/${adminAccessRoutes.login}`]: {
      post: accountOperation(
        "loginAdmin",
        "Authenticate an administrator by password and request email verification or use a recovery code",
        adminLoginResultSchema,
        adminLoginSchema,
      ),
    },
    [`/${restPrefix}/${adminAccessRoutes.verify}`]: {
      post: accountOperation(
        "verifyAdminLogin",
        "Complete administrator sign-in with an email code",
        adminVerifyResultSchema,
        adminFinishSchema,
      ),
    },
    [`/${restPrefix}/${adminAccessRoutes.resend}`]: {
      post: accountOperation(
        "resendAdminLoginCode",
        "Replace the administrator sign-in email code",
        adminLoginResultSchema,
      ),
    },
    [`/${restPrefix}/${adminAccessRoutes.session}`]: {
      get: accountOperation(
        "getAdminSession",
        "Check an active administrator session",
        acceptedSchema,
      ),
    },
    [`/${restPrefix}/${adminAccessRoutes.logout}`]: {
      post: accountOperation(
        "logoutAdmin",
        "End the administrator session",
        acceptedSchema,
      ),
    },
    [`/${restPrefix}/${adminManagementRoutes.accounts}`]: {
      get: accountOperation(
        "listAdministrators",
        "List administrator accounts",
        adminAccountsSchema,
      ),
      post: accountOperation(
        "addAdministrator",
        "Create an independent administrator account",
        acceptedSchema,
        adminCreateAccountSchema,
      ),
    },
    [`/${restPrefix}/${adminManagementRoutes.change}`]: {
      post: accountOperation(
        "changeAdministrator",
        "Enable, disable or delete an administrator",
        acceptedSchema,
        adminChangeAccountSchema,
      ),
    },
    [`/${restPrefix}/${adminSuspensionsRoute}`]: {
      post: accountOperation(
        "changeAdminSuspension",
        "Suspend or lift suspension for an account or owned site",
        acceptedSchema,
        adminSuspensionSchema,
      ),
    },
    [`/${restPrefix}/${adminExportRestrictionRoute}`]: {
      post: accountOperation(
        "changeAdminExportRestriction",
        "Restrict or lift an owner export restriction for an account or owned site",
        acceptedSchema,
        adminExportRestrictionSchema,
      ),
    },
    [`/${restPrefix}/${adminLimitRoute}`]: {
      post: accountOperation(
        "changeAdminLimit",
        "Set or clear a platform limit or an account override",
        acceptedSchema,
        adminLimitSchema,
      ),
    },
    [`/${restPrefix}/${adminCustomersRoute}`]: {
      get: {
        ...accountOperation(
          "listAdminCustomers",
          "Search customer accounts with a bounded cursor page",
          adminCustomersSchema,
        ),
        parameters: queryParameters(adminCustomersQuerySchema),
      },
    },
    [`/${restPrefix}/${adminCustomerRoute.replace(":accountId", "{accountId}")}`]:
      {
        get: {
          ...accountOperation(
            "readAdminCustomer",
            "Read one customer's summary, sites and effective limits",
            adminCustomerSchema,
          ),
          parameters: [
            {
              name: "accountId",
              in: "path",
              required: true,
              schema: z.toJSONSchema(z.uuid()),
            },
          ],
        },
      },
    [`/${restPrefix}/${adminAuditRoute}`]: {
      get: {
        ...accountOperation(
          "listAdminAudit",
          "Read the administrator audit log, newest first",
          adminAuditSchema,
        ),
        parameters: queryParameters(adminAuditQuerySchema),
      },
    },
    [`/${restPrefix}/${adminTrafficTopUpRoute}`]: {
      post: accountOperation(
        "grantAdminTrafficTopUp",
        "Grant an idempotent traffic top-up for the current UTC month",
        adminTrafficTopUpResultSchema,
        adminTrafficTopUpSchema,
      ),
    },
    [`/${restPrefix}/${maintenanceRoute}`]: {
      post: accountOperation(
        "changeMaintenance",
        "Schedule or clear a maintenance window for one surface",
        acceptedSchema,
        maintenanceCommandSchema,
      ),
    },
    [`/${restPrefix}/${operatorHealthRoute}`]: {
      get: accountOperation(
        "readOperatorHealth",
        "Read administrator-only dependency and resource health",
        operatorHealthSchema,
      ),
    },
    [`/${restPrefix}/${adminSmtpRoute}`]: {
      post: accountOperation(
        "replaceAdminSmtp",
        "Send a test message before activating administrator SMTP settings",
        z.strictObject({ status: z.literal("changed") }),
        adminSmtpSettingsSchema,
      ),
    },
    [`/${restPrefix}/${mailDeliveryPolicyRoute}`]: {
      get: accountOperation(
        "readMailDeliveryPolicy",
        "Read mail delivery policy",
        mailDeliveryPolicySchema,
      ),
      post: accountOperation(
        "saveMailDeliveryPolicy",
        "Update mail delivery policy",
        mailDeliveryPolicySchema,
        mailDeliveryPolicySchema,
      ),
    },
    [`/${restPrefix}/${adminAnnouncementRoutes.drafts}`]: {
      get: accountOperation(
        "listAnnouncementDrafts",
        "List recent announcement drafts",
        announcementDraftListSchema,
      ),
      post: accountOperation(
        "saveAnnouncementDraft",
        "Create, edit or roll back an announcement draft",
        announcementDraftSchema,
        announcementDraftCommandSchema,
      ),
    },
    [`/${restPrefix}/${adminAnnouncementRoutes.versions}`]: {
      post: accountOperation(
        "listAnnouncementVersions",
        "Read earlier announcement versions",
        announcementDraftListSchema,
        announcementVersionsInputSchema,
      ),
    },
    [`/${restPrefix}/${adminAnnouncementRoutes.audience}`]: {
      post: accountOperation(
        "previewAnnouncementAudience",
        "Preview matching recipients and enabled delivery channels",
        announcementAudiencePreviewSchema,
        announcementAudienceSchema,
      ),
    },
    [`/${restPrefix}/${adminAnnouncementRoutes.schedule}`]: {
      post: accountOperation(
        "scheduleAnnouncement",
        "Schedule the selected announcement revision",
        announcementScheduledSchema,
        announcementScheduleSchema,
      ),
    },
    [`/${restPrefix}/${adminAnnouncementRoutes.manage}`]: {
      post: accountOperation(
        "manageAnnouncement",
        "Apply a Dashboard revision, resurface, mark unread or resend email",
        announcementManagementResultSchema,
        announcementManagementSchema,
      ),
    },
    [`/${restPrefix}/${adminAnnouncementRoutes.report}`]: {
      post: accountOperation(
        "readAnnouncementReport",
        "Read audience, delivery and engagement metrics",
        announcementReportSchema,
        announcementReportInputSchema,
      ),
    },
    [`/${restPrefix}/${adminAnnouncementRoutes.csv}`]: {
      get: {
        operationId: "downloadAnnouncementReport",
        summary: "Download announcement recipient history as CSV",
        parameters: [
          {
            name: "id",
            in: "query",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": {
            description: "Announcement recipient report",
            content: { "text/csv": { schema: { type: "string" } } },
          },
          default: errorResponse(
            "The announcement report could not be downloaded",
          ),
        },
      },
    },
    [`/${restPrefix}/${mailTemplateRoutes.preview}`]: {
      post: accountOperation(
        "previewMailTemplate",
        "Preview the deployed email template with example data",
        mailTemplatePreviewSchema,
        mailTemplateInputSchema,
      ),
    },
    [`/${restPrefix}/${mailTemplateRoutes.test}`]: {
      post: accountOperation(
        "sendMailTemplateTest",
        "Send an example email to the verified administrator",
        mailTemplateTestResultSchema,
        mailTemplateInputSchema,
      ),
    },
    [`/${restPrefix}/${quotaMailHistoryRoute}`]: {
      get: accountOperation(
        "readQuotaMailHistory",
        "Read recent quota email delivery attempts",
        quotaMailHistorySchema,
      ),
    },
    [`/${restPrefix}/${mailSubmissionHistoryRoute}`]: {
      get: accountOperation(
        "readMailSubmissionHistory",
        "Read recent SMTP submission metadata for non-quota email",
        mailSubmissionHistorySchema,
      ),
    },
    [`/${restPrefix}/${quotaMailResendRoute}`]: {
      post: accountOperation(
        "resendQuotaMail",
        "Resend eligible failed traffic or storage quota emails",
        quotaMailResendResultSchema,
        quotaMailResendSchema,
      ),
    },
    [`/${restPrefix}/${adminRestorePreviewRoute}`]: {
      post: accountOperation(
        "readAdminRestorePreview",
        "Read a verified scoped recovery preview",
        adminRestorePreviewSchema,
        adminRestorePreviewRequestSchema,
      ),
    },
    [`/${restPrefix}/${adminRestoreApplyRoute}`]: {
      post: accountOperation(
        "applyAdminRestore",
        "Send one authorized scoped recovery to its waiting Worker",
        adminRestoreStatusSchema,
        adminRestoreApplyRequestSchema,
      ),
    },
    [`/${restPrefix}/${adminRestoreStatusRoute}`]: {
      post: accountOperation(
        "readAdminRestoreStatus",
        "Read the progress or recorded outcome of a scoped recovery",
        adminRestoreStatusSchema,
        adminRestoreStatusRequestSchema,
      ),
    },
    [`/${restPrefix}/${adminActionRoutes.begin}`]: {
      post: accountOperation(
        "beginAdminAction",
        "Reauthenticate and request an administrative action email code",
        adminSupportChallengeSchema,
        adminActionBeginSchema,
      ),
    },
    [`/${restPrefix}/${adminActionRoutes.confirm}`]: {
      post: accountOperation(
        "confirmAdminAction",
        "Confirm the exact administrative action with its email code",
        adminActionResultSchema,
        adminActionConfirmSchema,
      ),
    },
    [`/${restPrefix}/${adminSupportRoutes.begin}`]: {
      post: accountOperation(
        "beginAdminSupport",
        "Request a fresh support email code",
        adminSupportChallengeSchema,
        adminSupportBeginSchema,
      ),
    },
    [`/${restPrefix}/${adminSupportRoutes.confirm}`]: {
      post: accountOperation(
        "confirmAdminSupport",
        "Open a scoped read-only support session",
        adminSupportGrantedSchema,
        adminSupportConfirmSchema,
      ),
    },
    [`/${restPrefix}/${adminSupportRoutes.session}`]: {
      get: accountOperation(
        "readAdminSupport",
        "List sites in the active support session",
        adminSupportSessionSchema,
      ),
    },
    [`/${restPrefix}/${adminSupportRoutes.site.replace(":siteId", "{siteId}")}`]:
      {
        get: {
          ...accountOperation(
            "inspectAdminSupportSite",
            "Inspect site, draft, version and file metadata",
            adminSupportSiteSchema,
          ),
          parameters: [sitePathParameter],
        },
      },
    [`/${restPrefix}/${adminSupportRoutes.file.replace(":siteId", "{siteId}")}`]:
      {
        get: {
          operationId: "downloadAdminSupportFile",
          summary:
            "Download an owned file within the active administrator support session",
          parameters: [
            sitePathParameter,
            {
              name: "path",
              in: "query",
              required: true,
              schema: { type: "string", minLength: 1, maxLength: 2048 },
            },
            {
              name: "version",
              in: "query",
              schema: { type: "integer", minimum: 1 },
            },
          ],
          responses: {
            "200": {
              description: "Private file attachment",
              content: {
                "application/octet-stream": {
                  schema: { type: "string", format: "binary" },
                },
              },
            },
            default: errorResponse("The support file could not be read"),
          },
        },
      },
    [`/${restPrefix}/${adminSupportRoutes.end}`]: {
      post: accountOperation(
        "endAdminSupport",
        "End the active support session",
        acceptedSchema,
      ),
    },
    [`/${restPrefix}/${adminSetupRoutes.claim}`]: {
      post: accountOperation(
        "claimAdminSetup",
        "Exchange a bootstrap token for a setup-only cookie",
        acceptedSchema,
        adminClaimSchema,
      ),
    },
    [`/${restPrefix}/${adminSetupRoutes.prepare}`]: {
      post: accountOperation(
        "prepareAdminSetup",
        "Test SMTP and send the setup verification code",
        adminPrepareResultSchema,
        adminPrepareSchema,
      ),
    },
    [`/${restPrefix}/${adminSetupRoutes.finish}`]: {
      post: accountOperation(
        "finishAdminSetup",
        "Verify the setup email and issue recovery codes",
        adminRecoveryResultSchema,
        adminFinishSchema,
      ),
    },
    [`/${restPrefix}/${mcpOperationsRoute}`]: {
      get: accountOperation(
        "listMcpOperations",
        "Read recent MCP operations for the verified owner",
        mcpOperationHistorySchema,
      ),
    },
    [`/${restPrefix}/${mcpCredentialsRoute}`]: {
      get: accountOperation(
        "listMcpCredentials",
        "List the owner's MCP credentials",
        mcpCredentialListSchema,
      ),
      post: {
        ...accountOperation(
          "changeMcpCredential",
          "Manage an MCP credential",
          mcpCredentialResultSchema,
          mcpCredentialCommandSchema,
        ),
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: z.toJSONSchema(siteRequestKeySchema),
          },
        ],
      },
    },
    [`/${restPrefix}/${createSiteRoute}`]: {
      post: {
        ...accountOperation(
          "createSite",
          "Allocate a platform hostname, site and empty draft",
          createSiteResultSchema,
          createSiteSchema,
        ),
        parameters: [
          {
            name: createSiteHeaders.requestKey,
            in: "header",
            required: true,
            schema: z.toJSONSchema(siteRequestKeySchema),
          },
        ],
      },
    },
    [`/${restPrefix}/${siteLifecycleRoute}`]: {
      get: accountOperation(
        "listOwnedSites",
        "List sites and retained trash owned by the customer",
        siteCatalogSchema,
      ),
      post: {
        ...accountOperation(
          "changeSiteLifecycle",
          "Rename, trash, restore or permanently delete an owned site",
          siteLifecycleResultSchema,
          siteLifecycleSchema,
        ),
        parameters: [
          {
            name: createSiteHeaders.requestKey,
            in: "header",
            required: true,
            schema: z.toJSONSchema(siteRequestKeySchema),
          },
        ],
      },
    },
    [`/${restPrefix}/${siteVersionsRoute.replace(":siteId", "{siteId}")}`]: {
      parameters: [sitePathParameter],
      get: accountOperation(
        "listSiteVersions",
        "List retained versions and version trash for an owned site",
        siteVersionsSchema,
      ),
      post: {
        ...accountOperation(
          "changeVersionLifecycle",
          "Trash, restore or purge an owned version",
          versionLifecycleResultSchema,
          versionLifecycleSchema,
        ),
        parameters: [mutationHeaderParameter],
      },
    },
    [`/${restPrefix}/${siteSeoRoute.replace(":siteId", "{siteId}").replace(":versionId", "{versionId}")}`]:
      {
        parameters: [
          sitePathParameter,
          {
            name: "versionId",
            in: "path",
            required: true,
            schema: z.toJSONSchema(z.uuid()),
          },
        ],
        get: accountOperation(
          "readSiteSeo",
          "Read technical SEO for an owned retained version",
          seoStatusSchema,
        ),
        post: {
          ...accountOperation(
            "analyzeSiteSeo",
            "Queue technical SEO for an owned retained version",
            seoQueuedSchema,
            seoRequestSchema,
          ),
          parameters: [mutationHeaderParameter],
        },
      },
    [`/${restPrefix}/${draftRoutingRoute.replace(":siteId", "{siteId}")}`]: {
      parameters: [sitePathParameter],
      get: accountOperation(
        "readDraftRouting",
        "Read routing settings for an owned draft",
        draftRoutingSchema,
      ),
      post: {
        ...accountOperation(
          "changeDraftRouting",
          "Save versioned routing settings for an owned draft",
          draftRoutingResultSchema,
          draftRoutingSchema,
        ),
        parameters: [mutationHeaderParameter],
      },
    },
    [`/${restPrefix}/${storageUseRoute}`]: {
      get: accountOperation(
        "readStorageUse",
        "Read used, available and total storage for your account",
        storageUseSchema,
      ),
    },
    [`/${restPrefix}/${usageReportRoute}`]: {
      get: {
        ...accountOperation(
          "readUsageReport",
          "Read customer usage for your account or an owned site",
          usageReportSchema,
        ),
        parameters: Object.entries(usageReportQuerySchema.shape).map(
          ([name, schema]) => ({
            name,
            in: "query",
            required: !schema.isOptional(),
            schema: z.toJSONSchema(
              schema instanceof z.ZodOptional ? schema.unwrap() : schema,
            ),
          }),
        ),
      },
    },
    [`/${restPrefix}/${siteIndexingRoute.replace(":siteId", "{siteId}")}`]: {
      parameters: [sitePathParameter],
      get: accountOperation(
        "readSiteIndexing",
        "Read live indexing for an owned site",
        siteIndexingSchema,
      ),
      post: {
        ...accountOperation(
          "changeSiteIndexing",
          "Change live indexing for an owned site",
          siteIndexingSchema,
          siteIndexingSchema,
        ),
        parameters: [mutationHeaderParameter],
      },
    },
    [`/${restPrefix}/${sitePublicationRoute.replace(":siteId", "{siteId}")}`]: {
      parameters: [sitePathParameter],
      post: {
        ...accountOperation(
          "changeSitePublication",
          "Change the live selection for an owned site",
          publicationResultSchema,
          publicationSchema,
        ),
        parameters: [mutationHeaderParameter],
      },
    },
    [`/${restPrefix}/${siteDraftResetRoute.replace(":siteId", "{siteId}")}`]: {
      parameters: [sitePathParameter],
      post: {
        ...accountOperation(
          "resetSiteDraft",
          "Reset an owned draft after the required confirmation",
          draftResetResultSchema,
          draftResetSchema,
        ),
        parameters: [mutationHeaderParameter],
      },
    },
    [`/${restPrefix}/${siteDraftLeaseRoute.replace(":siteId", "{siteId}")}`]: {
      parameters: [
        {
          name: "siteId",
          in: "path",
          required: true,
          schema: z.toJSONSchema(z.uuid()),
        },
      ],
      get: accountOperation(
        "readDraftLease",
        "Read the current draft and its editing lease",
        siteDraftLeaseSchema.options[0],
      ),
      post: {
        ...accountOperation(
          "forceReleaseDraftLease",
          "Confirm forced release of the selected editing lease",
          releaseDraftLeaseResultSchema.extend({
            status: z.enum(["released", "finishing", "stale"]),
          }),
          releaseDraftLeaseSchema,
        ),
        parameters: [
          {
            name: createSiteHeaders.requestKey,
            in: "header",
            required: true,
            schema: z.toJSONSchema(siteRequestKeySchema),
          },
        ],
      },
    },
    [`/${restPrefix}/${accountRoutes.policies}`]: {
      get: accountOperation(
        "getAccountPolicies",
        "Read current legal versions",
        policyVersionsSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.register}`]: {
      post: accountOperation(
        "registerPasswordAccount",
        "Register a password account",
        acceptedSchema,
        registrationSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.resend}`]: {
      post: accountOperation(
        "resendVerification",
        "Request an email verification link",
        acceptedSchema,
        addressSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.verify}`]: {
      post: accountOperation(
        "verifyAccountEmail",
        "Consume an email verification link",
        acceptedSchema,
        consumeLinkSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.resetRequest}`]: {
      post: accountOperation(
        "requestPasswordReset",
        "Request a password reset link",
        acceptedSchema,
        addressSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.reset}`]: {
      post: accountOperation(
        "consumePasswordReset",
        "Consume a password reset link",
        acceptedSchema,
        resetSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.login}`]: {
      post: accountOperation(
        "loginPasswordAccount",
        "Sign in to the panel",
        signInResponseSchema,
        loginSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.logout}`]: {
      post: {
        ...accountOperation(
          "logoutPasswordAccount",
          "Sign out of this panel session",
          acceptedSchema,
        ),
        parameters: [panelCsrfHeaderParameter],
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${accountRoutes.session}`]: {
      get: {
        ...accountOperation(
          "getPanelSession",
          "Read the current panel session",
          panelAccountSessionSchema,
        ),
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${accountRoutes.onboarding}`]: {
      get: accountOperation(
        "getCustomerOnboarding",
        "Read the verified owner's saved onboarding progress",
        onboardingProgressSchema,
      ),
      post: accountOperation(
        "saveCustomerOnboarding",
        "Save the verified owner's onboarding progress",
        onboardingProgressSchema,
        onboardingProgressSchema,
      ),
    },
    [`/${restPrefix}/${notificationRetentionRoute}`]: {
      get: accountOperation(
        "getNotificationRetention",
        "Read the current notification retention for new entries",
        notificationRetentionSchema,
      ),
      post: accountOperation(
        "saveNotificationRetention",
        "Set notification retention for new entries",
        notificationRetentionSchema,
        notificationRetentionSchema,
      ),
    },
    [`/${restPrefix}/${ownerPrivacyRoutes.status}`]: {
      get: {
        ...accountOperation(
          "readOwnerPrivacy",
          "Read owner deletion status",
          ownerPrivacyStatusSchema,
        ),
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${ownerPrivacyRoutes.beginDeletion}`]: {
      post: {
        ...accountOperation(
          "beginOwnerDeletion",
          "Request an email code for owner deletion or cancellation",
          ownerActionChallengeSchema,
          beginOwnerDeletionSchema,
        ),
        parameters: [panelCsrfHeaderParameter],
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${ownerPrivacyRoutes.confirmDeletion}`]: {
      post: {
        ...accountOperation(
          "confirmOwnerDeletion",
          "Confirm owner deletion or cancellation with an email code",
          ownerPrivacyStatusSchema,
          confirmOwnerDeletionSchema,
        ),
        parameters: [panelCsrfHeaderParameter],
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${ownerPrivacyRoutes.exports}`]: {
      get: {
        ...accountOperation(
          "listOwnerExports",
          "List the verified owner's data exports",
          ownerExportsSchema,
        ),
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${ownerPrivacyRoutes.beginExport}`]: {
      post: {
        ...accountOperation(
          "beginOwnerExport",
          "Request an email code to export your data",
          ownerActionChallengeSchema,
          ownerExportRequestSchema,
        ),
        parameters: [panelCsrfHeaderParameter],
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${ownerPrivacyRoutes.confirmExport}`]: {
      post: {
        ...accountOperation(
          "confirmOwnerExport",
          "Verify the export code and queue the archive",
          ownerExportSchema,
          ownerExportCodeSchema,
        ),
        parameters: [panelCsrfHeaderParameter],
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${ownerPrivacyRoutes.downloadExport.replace(":id", "{id}")}`]:
      {
        get: {
          operationId: "downloadOwnerExport",
          summary: "Download an unexpired ZIP owned by the signed-in account",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: z.toJSONSchema(z.uuid()),
            },
          ],
          security: [{ panelSession: [] }],
          responses: {
            "200": {
              description: "Private ZIP archive",
              content: {
                "application/zip": {
                  schema: { type: "string", format: "binary" },
                },
              },
            },
            default: errorResponse("The export is unavailable"),
          },
        },
      },
    [`/${restPrefix}/${customerActivityRoute}`]: {
      get: accountOperation(
        "getCustomerActivity",
        "Read the verified owner's recent site activity",
        customerActivitySchema,
      ),
    },
    [`/${restPrefix}/${customerAnnouncementsRoute}`]: {
      get: accountOperation(
        "listCustomerAnnouncements",
        "List active Dashboard announcements for this customer",
        customerAnnouncementsSchema,
      ),
      post: accountOperation(
        "updateCustomerAnnouncement",
        "Record a view, read or dismissal of an announcement",
        z.strictObject({ updated: z.literal(true) }),
        customerAnnouncementCommandSchema,
      ),
    },
    [`/${restPrefix}/${notificationInboxRoute}`]: {
      get: accountOperation(
        "getCustomerNotificationInbox",
        "Read the verified owner's latest notifications and unread count",
        notificationInboxSchema,
      ),
      post: accountOperation(
        "updateCustomerNotificationInbox",
        "Mark notifications read or delete a notification for the verified owner",
        notificationInboxSchema,
        notificationInboxCommandSchema,
      ),
    },
    [`/${restPrefix}/${notificationPreferencesRoute}`]: {
      get: accountOperation(
        "getCustomerNotificationPreferences",
        "Read the verified owner's effective notification channel preferences",
        notificationPreferencesSchema,
      ),
      post: accountOperation(
        "saveCustomerNotificationPreference",
        "Set one optional notification channel for the verified owner",
        notificationPreferencesSchema,
        notificationPreferenceChangeSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.profile}`]: {
      get: accountOperation(
        "getCustomerProfile",
        "Read the verified owner's profile",
        customerProfileSchema,
      ),
      post: accountOperation(
        "saveCustomerProfile",
        "Save the verified owner's profile language",
        customerProfileSchema,
        customerProfileUpdateSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.googleStart}`]: {
      post: accountOperation(
        "startGoogleSignIn",
        "Start Google sign-in or linking",
        googleRedirectSchema,
        googleStartSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.googleCallback}`]: {
      get: {
        operationId: "completeGoogleSignIn",
        summary: "Complete the browser Google redirect",
        responses: {
          "303": { description: "Return the browser to the account screen" },
        },
      },
    },
    [`/${restPrefix}/${accountRoutes.otpVerify}`]: {
      post: accountOperation(
        "verifyLoginCode",
        "Verify the emailed login code",
        signInResponseSchema,
        otpCodeSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.otpResend}`]: {
      post: accountOperation(
        "resendLoginCode",
        "Replace the emailed login code",
        otpPendingSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.otpSettings}`]: {
      post: accountOperation(
        "changeLoginOtpSettings",
        "Change the login OTP requirement",
        acceptedSchema,
        otpSettingsSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.sessions}`]: {
      get: accountOperation(
        "listPanelSessions",
        "List the current customer's panel sessions",
        sessionManagementSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.sessionRevoke}`]: {
      post: accountOperation(
        "revokePanelSession",
        "End an owned panel session",
        acceptedSchema,
        sessionSelectionSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.pendingSessions}`]: {
      get: accountOperation(
        "listPanelSessionsAtLimit",
        "List sessions eligible for replacement",
        sessionLimitSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.sessionReplace}`]: {
      post: accountOperation(
        "replacePanelSession",
        "Admit a new session by replacing a selected session",
        signInResponseSchema,
        sessionSelectionSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.activity}`]: {
      get: accountOperation(
        "listSignInActivity",
        "List owner-only sign-in history and security alerts",
        signInActivitySchema,
      ),
    },
    [`/${restPrefix}/${serviceStatusRoute}`]: {
      get: {
        operationId: "getServiceStatus",
        summary: "Get the API process status",
        responses: {
          "200": {
            description: "The API process is serving requests",
            content: {
              "application/json": {
                schema: z.toJSONSchema(serviceStatusSchema, {
                  target: "draft-2020-12",
                }),
              },
            },
          },
          "500": errorResponse("An unexpected error occurred"),
        },
      },
    },
    [`/${restPrefix}/${panelEventsRoute}`]: {
      get: {
        operationId: "getPanelEvents",
        summary: "Subscribe to scoped panel change events",
        security: [{ panelSession: [] }],
        parameters: [
          {
            name: "Last-Event-ID",
            in: "header",
            required: false,
            schema: z.toJSONSchema(eventCursorSchema),
          },
        ],
        responses: {
          "200": {
            description: "Event stream for the current session's account",
            content: { "text/event-stream": { schema: { type: "string" } } },
          },
          "400": errorResponse("Invalid event cursor"),
          "401": errorResponse("A current session is required"),
          "403": errorResponse("The request is outside the panel origin"),
          "500": errorResponse("An unexpected error occurred"),
        },
      },
    },
  },
  components: {
    schemas: {
      RestError: z.toJSONSchema(restErrorSchema),
    },
    securitySchemes: {
      panelSession: { type: "apiKey", in: "cookie", name: panelSessionCookie },
    },
  },
};
