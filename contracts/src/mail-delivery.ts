import { z } from "zod";

export const mailDeliveryPolicyRoute = "admin/mail/delivery-policy";
export const mailDeliveryPolicySchema = z.strictObject({
  retryMinutes: z.array(z.int().min(1).max(1440)).max(10),
  retentionMonths: z.int().min(1).max(24),
});
export type MailDeliveryPolicy = z.infer<typeof mailDeliveryPolicySchema>;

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
