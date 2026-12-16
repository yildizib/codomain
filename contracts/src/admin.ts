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
