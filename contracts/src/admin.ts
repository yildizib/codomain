import { z } from "zod";

export const adminSetupRoutes = {
  claim: "admin/setup/claim",
  prepare: "admin/setup/prepare",
  finish: "admin/setup/finish",
} as const;
export const adminManagementRoutes = {
  accounts: "admin/accounts",
  change: "admin/accounts/change",
} as const;
export const adminSupportRoutes = {
  begin: "admin/support/begin",
  confirm: "admin/support/confirm",
  session: "admin/support",
  site: "admin/support/sites/:siteId",
  file: "admin/support/sites/:siteId/file",
  end: "admin/support/end",
} as const;
export const adminSuspensionsRoute = "admin/suspensions";
export const scopedRestoreTargetSchema = z.discriminatedUnion("scope", [
  z.strictObject({ scope: z.literal("account"), accountId: z.uuid() }),
  z.strictObject({
    scope: z.literal("site"),
    accountId: z.uuid(),
    siteId: z.uuid(),
  }),
  z.strictObject({
    scope: z.literal("version"),
    accountId: z.uuid(),
    siteId: z.uuid(),
    versionId: z.uuid(),
  }),
]);
export type ScopedRestoreTarget = z.infer<typeof scopedRestoreTargetSchema>;
const restoreDigest = z.string().regex(/^[a-f0-9]{64}$/);
const scopedFileImpact = z.strictObject({
  added: z.array(z.string()),
  removed: z.array(z.string()),
  replaced: z.array(z.string()),
});
const restoreSiteState = z.enum(["online", "offline", "trash", "purging"]);
export const adminRestorePreviewRoute = "admin/recovery/preview";
export const adminRestorePreviewRequestSchema = z.strictObject({
  previewSha256: restoreDigest,
});
export const adminRestorePreviewSchema = z.strictObject({
  target: scopedRestoreTargetSchema,
  point: z.uuid(),
  backupManifestSha256: restoreDigest,
  previewSha256: restoreDigest,
  currentAccountPresent: z.boolean().nullable(),
  sites: z.array(
    z.strictObject({
      siteId: z.uuid(),
      currentHostname: z.string().nullable(),
      archivedHostname: z.string().nullable(),
      currentSiteState: restoreSiteState.nullable(),
      archivedSiteState: restoreSiteState.nullable(),
      currentLiveVersionId: z.uuid().nullable(),
      archivedLiveVersionId: z.uuid().nullable(),
      minimumVersionFloor: z.number().int().min(0),
      draftFiles: scopedFileImpact.nullable(),
      versions: z.array(
        z.strictObject({
          id: z.uuid(),
          currentNumber: z.number().int().positive().nullable(),
          archivedNumber: z.number().int().positive().nullable(),
          files: scopedFileImpact,
        }),
      ),
    }),
  ),
  expiresAt: z.iso.datetime(),
});
export type AdminRestorePreview = z.infer<typeof adminRestorePreviewSchema>;
const suspensionTarget = {
  accountId: z.uuid(),
  siteId: z.uuid().optional(),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .regex(/^[^\p{Cc}]+$/u),
};
export const adminSuspensionSchema = z.discriminatedUnion("action", [
  z.strictObject({
    ...suspensionTarget,
    action: z.literal("suspend"),
    endsAt: z.iso.datetime().nullable(),
  }),
  z.strictObject({ ...suspensionTarget, action: z.literal("lift") }),
]);
export type AdminSuspension = z.infer<typeof adminSuspensionSchema>;
export const adminExportRestrictionRoute = "admin/export-restrictions";
export const adminExportRestrictionSchema = z.strictObject({
  ...suspensionTarget,
  action: z.enum(["restrict", "lift"]),
});
export type AdminExportRestriction = z.infer<
  typeof adminExportRestrictionSchema
>;
export const adminLimitRoute = "admin/limits";
const limitTarget = {
  accountId: z.uuid().nullable(),
  reason: suspensionTarget.reason,
};
const countLimit = z.int().min(0).max(2_147_483_647).nullable();
const positiveLimit = z.int().min(1).max(2_147_483_647).nullable();
export const adminLimitSchema = z.discriminatedUnion("resource", [
  z.strictObject({
    ...limitTarget,
    resource: z.literal("panel-sessions"),
    value: positiveLimit,
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.literal("mcp-tokens"),
    value: countLimit,
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.literal("site-slots"),
    value: countLimit,
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.literal("subdomain-changes"),
    value: countLimit,
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.literal("account-storage-bytes"),
    value: z.int().min(0).nullable(),
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.literal("export-cooldown-hours"),
    value: positiveLimit,
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.enum([
      "upload-file-bytes",
      "upload-batch-bytes",
      "upload-files-per-batch",
    ]),
    value: positiveLimit,
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.enum(["upload-processing-seconds", "draft-lease-seconds"]),
    value: z.int().min(1).max(86_400).nullable(),
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.literal("versions-per-site"),
    value: z.int().min(2).max(2_147_483_647).nullable(),
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.literal("redirects-per-site"),
    value: z.int().min(0).max(100).nullable(),
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.literal("monthly-site-traffic-bytes"),
    value: z.int().min(0).nullable(),
  }),
  z.strictObject({
    ...limitTarget,
    resource: z.enum([
      "mcp-account-requests",
      "mcp-token-requests",
      "mcp-site-creations",
      "mcp-active-operations",
    ]),
    value: positiveLimit,
  }),
]);
export type AdminLimit = z.infer<typeof adminLimitSchema>;
export const adminActionRoutes = {
  begin: "admin/actions/begin",
  confirm: "admin/actions/confirm",
} as const;
const deletionAction = {
  action: z.enum(["schedule", "cancel"]),
  accountId: suspensionTarget.accountId,
  reason: suspensionTarget.reason,
};
const emergencyAction = {
  target: z.discriminatedUnion("scope", [
    z.strictObject({ scope: z.literal("account"), accountId: z.uuid() }),
    z.strictObject({ scope: z.literal("platform") }),
  ]),
  reason: suspensionTarget.reason,
};
const scopedRestoreActionSchema = z.strictObject({
  kind: z.literal("scoped-restore"),
  target: scopedRestoreTargetSchema,
  backupManifestSha256: restoreDigest,
  previewSha256: restoreDigest,
  reason: suspensionTarget.reason,
});
export const adminActionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...deletionAction, kind: z.literal("account-deletion") }),
  z.strictObject({
    ...deletionAction,
    kind: z.literal("site-deletion"),
    siteId: z.uuid(),
  }),
  z.strictObject({
    ...emergencyAction,
    kind: z.literal("end-sessions"),
    requirePasswordRenewal: z.boolean(),
  }),
  z.strictObject({ ...emergencyAction, kind: z.literal("revoke-mcp") }),
  scopedRestoreActionSchema,
]);
export type AdminAction = z.infer<typeof adminActionSchema>;
export type ScopedRestoreAction = z.infer<typeof scopedRestoreActionSchema>;
export const adminRestoreApplyRoute = "admin/recovery/apply";
// The caller chooses the request ID so it can still ask for the outcome when
// the response is lost. The same ID identifies the durable audit record.
export const adminRestoreApplyRequestSchema = z.strictObject({
  command: scopedRestoreActionSchema,
  authorizationId: z.uuid(),
  requestId: z.uuid(),
});
export type AdminRestoreApplyRequest = z.infer<
  typeof adminRestoreApplyRequestSchema
>;
export const adminRestoreStatusRoute = "admin/recovery/status";
export const adminRestoreStatusRequestSchema = z.strictObject({
  requestId: z.uuid(),
});
export const adminRestoreStatusSchema = z.strictObject({
  status: z.enum(["queued", "running", "succeeded", "failed", "unknown"]),
  backupId: z.uuid().optional(),
});
export type AdminRestoreStatus = z.infer<typeof adminRestoreStatusSchema>;
export const scopedRestoreRunRequestSchema =
  adminRestoreApplyRequestSchema.extend({
    adminId: z.uuid(),
    version: z.number().int().min(0),
    sessionDigest: restoreDigest,
  });
export function serializeScopedRestoreAction(command: ScopedRestoreAction) {
  const { target } = command;
  return JSON.stringify([
    command.kind,
    target.scope,
    target.accountId,
    "siteId" in target ? target.siteId : null,
    "versionId" in target ? target.versionId : null,
    command.backupManifestSha256,
    command.previewSha256,
    command.reason,
  ]);
}
export const adminActionBeginSchema = z.strictObject({
  command: adminActionSchema,
  password: z.string().min(1).max(1024),
});
export const adminActionConfirmSchema = z.strictObject({
  command: adminActionSchema,
  challengeId: z.uuid(),
  code: z.string().regex(/^\d{6}$/),
});
export const adminActionResultSchema = z.strictObject({
  accepted: z.literal(true),
  restoreAuthorization: z
    .strictObject({ id: z.uuid(), expiresAt: z.iso.datetime() })
    .optional(),
});

export const adminSetupCookie = "__Host-codomain-admin-setup";
export const adminSessionCookie = "__Host-codomain-admin-session";
export const adminOtpCookie = "__Host-codomain-admin-otp";

export const adminAccessRoutes = {
  login: "admin/login",
  verify: "admin/login/verify",
  resend: "admin/login/resend",
  session: "admin/session",
  logout: "admin/logout",
} as const;

const address = z.email().max(254);
const headerValue = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[^\p{Cc}]+$/u);

export const adminSmtpSettingsSchema = z.strictObject({
  connection: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("local") }),
    z.strictObject({
      kind: z.literal("external"),
      host: z.hostname(),
      port: z.int().min(1).max(65_535),
      transport: z.enum(["starttls", "tls"]),
      auth: z
        .strictObject({
          username: z.string().min(1).max(320),
          password: z.string().min(1).max(1024),
        })
        .optional(),
    }),
  ]),
  sender: z.strictObject({ name: headerValue, address }),
  replyTo: address.optional(),
  connectionTimeoutMs: z.int().min(1000).max(60_000),
});

export type AdminSmtpSettings = z.infer<typeof adminSmtpSettingsSchema>;
export const adminSmtpRoute = "admin/smtp";

const setupToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const adminClaimSchema = z.strictObject({ token: setupToken });
export const adminPrepareSchema = z.strictObject({
  email: address,
  language: z.enum(["en", "tr"]),
  password: z.string().min(8).max(128),
  smtp: adminSmtpSettingsSchema,
});
export const adminPrepareResultSchema = z.strictObject({
  status: z.enum(["code-sent", "smtp-test-failed", "code-delivery-failed"]),
});
export const adminFinishSchema = z.strictObject({
  code: z.string().regex(/^\d{6}$/),
});
export const adminRecoveryResultSchema = z.strictObject({
  recoveryCodes: z.array(setupToken).length(10),
});
export const adminVerifyResultSchema = z.strictObject({
  accepted: z.literal(true),
  recoveryCodes: z.array(setupToken).length(10).optional(),
});
export const adminCreateAccountSchema = z.strictObject({
  email: address,
  language: z.enum(["en", "tr"]),
  password: z.string().min(8).max(128),
});
export const adminChangeAccountSchema = z.strictObject({
  id: z.uuid(),
  action: z.enum(["disable", "enable", "delete"]),
});
export const adminAccountsSchema = z.array(
  z.strictObject({
    id: z.uuid(),
    email: address,
    language: z.enum(["en", "tr"]),
    verifiedAt: z.iso.datetime().nullable(),
    disabledAt: z.iso.datetime().nullable(),
  }),
);
export type AdminAccounts = z.infer<typeof adminAccountsSchema>;
export type AdminAccountAction = z.infer<
  typeof adminChangeAccountSchema
>["action"];
export const adminSupportBeginSchema = z.strictObject({
  email: address,
  reason: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .regex(/^[^\p{Cc}]+$/u),
});
export const adminSupportChallengeSchema = z.strictObject({
  challengeId: z.uuid(),
  expiresAt: z.iso.datetime(),
});
export const adminSupportConfirmSchema = z.strictObject({
  challengeId: z.uuid(),
  code: z.string().regex(/^\d{6}$/),
});
export const adminSupportFileQuerySchema = z.strictObject({
  path: z.string().min(1).max(2048),
  version: z
    .string()
    .regex(/^[1-9]\d{0,8}$/)
    .transform(Number)
    .optional(),
});
const supportExpiry = { expiresAt: z.iso.datetime() };
export const adminSupportGrantedSchema = z.strictObject(supportExpiry);
const supportSite = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  state: z.enum(["online", "offline", "trashed", "purging"]),
});
export const adminSupportSessionSchema = z.strictObject({
  ...supportExpiry,
  sites: z.array(supportSite),
});
const supportFiles = z.array(
  z.strictObject({ path: z.string(), size: z.int().nonnegative() }),
);
export const adminSupportSiteSchema = z.strictObject({
  ...supportExpiry,
  site: supportSite,
  draft: z
    .strictObject({ revision: z.int().nonnegative(), files: supportFiles })
    .nullable(),
  versions: z.array(
    z.strictObject({
      number: z.int().positive(),
      description: z.string().nullable(),
      files: supportFiles,
    }),
  ),
});
export type AdminSupportSession = z.infer<typeof adminSupportSessionSchema>;
export type AdminSupportSite = z.infer<typeof adminSupportSiteSchema>;
export const adminLoginSchema = z.strictObject({
  email: address,
  password: z.string().min(1).max(128),
  recoveryCode: setupToken.optional(),
});
export const adminLoginResultSchema = z.strictObject({
  status: z.enum(["otp-required", "signed-in", "mail-unavailable"]),
});

export const adminCustomersRoute = "admin/customers";
export const adminCustomerRoute = "admin/customers/:accountId";
export const adminAuditRoute = "admin/audit";
export const adminTrafficTopUpRoute = "admin/traffic-top-ups";
export const adminTrafficTopUpMaxBytes = 1_099_511_627_776;

export const adminCustomerStateSchema = z.enum([
  "active",
  "suspended",
  "pending-deletion",
  "unverified",
]);
export const adminCursorSchema = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/);
const adminPageSize = z.coerce.number().int().min(1).max(100);
export const adminCustomersQuerySchema = z.strictObject({
  search: z.string().trim().min(1).max(254).optional(),
  state: adminCustomerStateSchema.optional(),
  cursor: adminCursorSchema.optional(),
  limit: adminPageSize.optional(),
});
export type AdminCustomersQuery = z.infer<typeof adminCustomersQuerySchema>;
const adminCustomerSummary = {
  id: z.uuid(),
  email: z.string(),
  createdAt: z.iso.datetime(),
  state: adminCustomerStateSchema,
  siteCount: z.int().nonnegative(),
};
export const adminCustomersSchema = z.strictObject({
  customers: z.array(z.strictObject(adminCustomerSummary)),
  nextCursor: adminCursorSchema.nullable(),
});
export const adminLimitSourceSchema = z.enum(["default", "account", "site"]);
const bytes = z.string().regex(/^\d+$/);
export const adminCustomerSchema = z.strictObject({
  customer: z.strictObject(adminCustomerSummary),
  sites: z.array(
    z.strictObject({
      id: z.uuid(),
      name: z.string(),
      hostname: z.hostname(),
      state: z.enum(["online", "offline", "trash"]),
      suspended: z.boolean(),
      liveVersion: z.int().positive().nullable(),
      trafficMonth: z.string().regex(/^\d{4}-\d{2}$/),
      trafficUsedBytes: bytes,
      trafficLimitBytes: bytes.nullable(),
      trafficTopUpBytes: bytes,
      trafficLimitSource: adminLimitSourceSchema,
      storageCapBytes: z.int().nonnegative().nullable(),
    }),
  ),
  limits: z.array(
    z.strictObject({
      resource: z.enum([
        "site-slots",
        "account-storage-bytes",
        "monthly-site-traffic-bytes",
        "versions-per-site",
        "subdomain-changes",
        "upload-file-bytes",
        "upload-batch-bytes",
        "upload-files-per-batch",
      ]),
      value: z.int().nonnegative().nullable(),
      source: adminLimitSourceSchema,
    }),
  ),
});
export type AdminCustomer = z.infer<typeof adminCustomerSchema>;

export const adminAuditQuerySchema = z.strictObject({
  action: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9][a-z0-9._-]*$/)
    .optional(),
  cursor: adminCursorSchema.optional(),
  limit: adminPageSize.optional(),
});
export type AdminAuditQuery = z.infer<typeof adminAuditQuerySchema>;
export const adminAuditSchema = z.strictObject({
  entries: z.array(
    z.strictObject({
      id: z.uuid(),
      occurredAt: z.iso.datetime(),
      actor: z.string(),
      action: z.string(),
      target: z
        .strictObject({
          scope: z.enum(["platform", "account", "site", "version"]),
          accountId: z.uuid().nullable(),
          siteId: z.uuid().nullable(),
        })
        .nullable(),
      outcome: z.enum(["succeeded", "denied", "failed"]),
      reason: z.string().nullable(),
      previous: z.string().nullable(),
      next: z.string().nullable(),
    }),
  ),
  nextCursor: adminCursorSchema.nullable(),
});

export const adminTrafficTopUpSchema = z.strictObject({
  requestId: z.uuid(),
  target: z.discriminatedUnion("scope", [
    z.strictObject({ scope: z.literal("account"), accountId: z.uuid() }),
    z.strictObject({
      scope: z.literal("site"),
      accountId: z.uuid(),
      siteId: z.uuid(),
    }),
  ]),
  bytes: z.int().min(1).max(adminTrafficTopUpMaxBytes),
  reason: suspensionTarget.reason,
});
export type AdminTrafficTopUp = z.infer<typeof adminTrafficTopUpSchema>;
export const adminTrafficTopUpResultSchema = z.strictObject({
  status: z.enum(["applied", "replayed"]),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  totalTopUpBytes: bytes,
});
