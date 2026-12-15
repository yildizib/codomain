import { z } from "zod";

export const accountRoutes = {
  policies: "account/policies",
  register: "account/register",
  resend: "account/verification/resend",
  verify: "account/verification/consume",
  resetRequest: "account/password-reset/request",
  reset: "account/password-reset/consume",
  login: "account/login",
  logout: "account/logout",
  session: "account/session",
  googleStart: "account/google/start",
  googleCallback: "account/google/callback",
  otpVerify: "account/login/otp/verify",
  otpResend: "account/login/otp/resend",
  otpSettings: "account/otp/settings",
  sessions: "account/sessions",
  sessionRevoke: "account/sessions/revoke",
  pendingSessions: "account/login/sessions",
  sessionReplace: "account/login/sessions/replace",
  activity: "account/sign-in-activity",
  onboarding: "account/onboarding",
  profile: "account/profile",
} as const;
export const customerProfileSchema = z.strictObject({
  email: z.string().min(1),
  language: z.enum(["en", "tr"]),
});
export const customerProfileUpdateSchema = customerProfileSchema.pick({
  language: true,
});
export const onboardingProgressSchema = z.strictObject({
  step: z.enum([
    "intro",
    "site",
    "credential",
    "connection",
    "prompt",
    "publish",
  ]),
  status: z.enum(["active", "skipped", "complete"]),
});
export type OnboardingProgress = z.infer<typeof onboardingProgressSchema>;

export const policyVersionsSchema = z.strictObject({
  terms: z.string().min(1),
  privacy: z.string().min(1),
});
export const registrationSchema = z.strictObject({
  email: z.string(),
  password: z.string(),
  language: z.enum(["en", "tr"]),
  policies: policyVersionsSchema,
});
export const addressSchema = z.strictObject({ email: z.string() });
export const consumeLinkSchema = z.strictObject({ token: z.string() });
export const resetSchema = z.strictObject({
  token: z.string(),
  password: z.string(),
});
export const loginSchema = z.strictObject({
  email: z.string(),
  password: z.string(),
  remember: z.boolean().optional(),
});
export const acceptedSchema = z.strictObject({ accepted: z.literal(true) });
export const panelAccountSessionSchema = z.strictObject({
  verified: z.boolean(),
  csrfToken: z.string(),
});
export const otpCodeSchema = z.strictObject({
  code: z.string().regex(/^\d{6}$/),
});
export const otpSettingsSchema = z.strictObject({ enabled: z.boolean() });
export const sessionSelectionSchema = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{64}$/),
});
export const otpPendingSchema = z.strictObject({
  status: z.literal("otp-required"),
  expiresAt: z.int().positive(),
  resendAt: z.int().positive(),
});
const sessionSummarySchema = z.strictObject({
  id: z.string(),
  expiresAt: z.int(),
  lastActivityAt: z.int(),
  device: z.string().nullable(),
  browser: z.string().nullable(),
  ip: z.string().nullable(),
});
export const sessionManagementSchema = z.strictObject({
  sessions: z.array(sessionSummarySchema),
  loginOtpEnabled: z.boolean(),
  currentId: z.string(),
});
export const sessionLimitSchema = z.strictObject({
  status: z.literal("session-limit"),
  sessions: z.array(sessionSummarySchema),
});
export const signInResponseSchema = z.union([
  panelAccountSessionSchema,
  otpPendingSchema,
  sessionLimitSchema,
]);
export type SignInResponse = z.infer<typeof signInResponseSchema>;
export type SessionManagement = z.infer<typeof sessionManagementSchema>;
export const googleStartSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("login"), remember: z.boolean() }),
  z.strictObject({
    kind: z.literal("register"),
    remember: z.boolean(),
    registration: z.strictObject({
      language: z.enum(["en", "tr"]),
      policies: policyVersionsSchema,
    }),
  }),
  z.strictObject({ kind: z.literal("link"), password: z.string() }),
]);
export const googleRedirectSchema = z.strictObject({ url: z.url() });
export const signInActivitySchema = z.strictObject({
  activity: z.array(
    z.strictObject({
      id: z.uuid(),
      recordedAt: z.iso.datetime(),
      ip: z.string(),
      device: z.string(),
      browser: z.string(),
      method: z.enum(["password", "google"]),
      outcome: z.enum(["success", "incorrect-password", "incorrect-otp"]),
    }),
  ),
  alerts: z.array(
    z.strictObject({
      id: z.uuid(),
      activityId: z.uuid(),
      recordedAt: z.iso.datetime(),
      kind: z.enum(["new-device", "password-failures"]),
      ip: z.string(),
      device: z.string(),
      browser: z.string(),
    }),
  ),
});
export type SignInActivity = z.infer<typeof signInActivitySchema>;
