import { z } from "zod";

export const mailDeliveryPolicyRoute = "admin/mail/delivery-policy";
export const mailTemplateRoutes = {
  preview: "admin/mail/templates/preview",
  test: "admin/mail/templates/test",
} as const;
export const mailTemplateInputSchema = z.strictObject({
  template: z.enum(["verify-email", "reset-password"]),
  language: z.enum(["en", "tr"]),
});
export type MailTemplateInput = z.infer<typeof mailTemplateInputSchema>;
export const mailTemplatePreviewSchema = z.strictObject({
  subject: z.string(),
  text: z.string(),
  html: z.string(),
});
export const mailTemplateTestResultSchema = z.strictObject({
  status: z.enum(["sent", "failed"]),
});
export const mailDeliveryPolicySchema = z.strictObject({
  retryMinutes: z.array(z.int().min(1).max(1440)).max(10),
  retentionMonths: z.int().min(1).max(24),
});
export type MailDeliveryPolicy = z.infer<typeof mailDeliveryPolicySchema>;

export const mailSubmissionHistoryRoute = "admin/mail/submissions";
export const submittedMailTemplateSchema = z.enum([
  "verify-email",
  "reset-password",
  "customer-sign-in-code",
  "owner-privacy-code",
  "customer-sign-in-alert",
  "account-suspension",
  "site-suspension",
  "support-started",
  "administrative-notice",
  "owner-export-ready",
  "upload-blocked",
  "operator-alert",
  "smtp-test",
  "admin-sign-in-code",
  "admin-support-code",
  "admin-action-code",
  "announcement",
]);
export type SubmittedMailTemplate = z.infer<typeof submittedMailTemplateSchema>;
export const mailSubmissionHistorySchema = z.array(
  z.strictObject({
    attemptId: z.uuid(),
    recipient: z.email(),
    language: z.enum(["en", "tr"]),
    template: submittedMailTemplateSchema,
    status: z.enum(["processing", "sent", "failed"]),
    error: z
      .enum(["smtp-rejected", "smtp-temporary", "smtp-unknown"])
      .nullable(),
    responseCode: z.int().nullable(),
    messageId: z.string(),
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime().nullable(),
  }),
);

export const quotaMailHistoryRoute = "admin/mail/quota";
export const quotaMailResendRoute = "admin/mail/quota/resend";
export const quotaMailResendSchema = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(50),
});
export const quotaMailResendResultSchema = z.strictObject({
  queued: z.array(z.uuid()),
});
export const quotaMailHistorySchema = z.array(
  z.strictObject({
    mailId: z.uuid(),
    resendable: z.boolean(),
    attemptId: z.uuid(),
    recipient: z.email(),
    language: z.enum(["en", "tr"]),
    type: z.enum(["quota-warning", "quota-exhausted"]),
    template: z.literal("quota-notice"),
    status: z.enum(["processing", "sent", "failed", "retrying"]),
    retryCount: z.int().nonnegative(),
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime().nullable(),
    nextAttemptAt: z.iso.datetime().nullable(),
    error: z.enum(["smtp-rejected", "smtp-temporary"]).nullable(),
    responseCode: z.int().nullable(),
    messageId: z.string(),
  }),
);
export type QuotaMailHistory = z.infer<typeof quotaMailHistorySchema>;
export type MailSubmissionHistory = z.infer<typeof mailSubmissionHistorySchema>;
