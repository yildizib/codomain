import { z } from "zod";

export const ownerPrivacyRoutes = {
  status: "account/privacy",
  beginDeletion: "account/privacy/deletion/begin",
  confirmDeletion: "account/privacy/deletion/confirm",
} as const;

export const ownerPrivacyStatusSchema = z.strictObject({
  deletionDueAt: z.iso.datetime().nullable(),
  reauthentication: z.enum(["password", "google", "verified-google"]),
});

export const beginOwnerDeletionSchema = z.discriminatedUnion("purpose", [
  z.strictObject({
    purpose: z.literal("schedule-deletion"),
    password: z.string().min(1).max(1024).optional(),
  }),
  z.strictObject({ purpose: z.literal("cancel-deletion") }),
]);

export const confirmOwnerDeletionSchema = z.strictObject({
  purpose: z.enum(["schedule-deletion", "cancel-deletion"]),
  id: z.uuid(),
  code: z.string().regex(/^[0-9]{6}$/),
});

export const ownerActionChallengeSchema = z.strictObject({
  id: z.uuid(),
  expiresAt: z.iso.datetime(),
});
export type OwnerPrivacyStatus = z.infer<typeof ownerPrivacyStatusSchema>;
export type OwnerActionChallenge = z.infer<typeof ownerActionChallengeSchema>;
