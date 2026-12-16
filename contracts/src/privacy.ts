import { z } from "zod";

export const ownerPrivacyRoutes = {
  status: "account/privacy",
  beginDeletion: "account/privacy/deletion/begin",
  confirmDeletion: "account/privacy/deletion/confirm",
  exports: "account/privacy/exports",
  beginExport: "account/privacy/exports/begin",
  confirmExport: "account/privacy/exports/confirm",
  downloadExport: "account/privacy/exports/:id/download",
} as const;

export const ownerPrivacyStatusSchema = z.strictObject({
  deletionDueAt: z.iso.datetime().nullable(),
  suspended: z.boolean(),
  administratorDeletion: z.boolean(),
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
export const ownerExportCodeSchema = confirmOwnerDeletionSchema.omit({
  purpose: true,
});
export const ownerExportRequestSchema = z.strictObject({});
export const ownerExportSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(["queued", "ready", "failed", "expired"]),
  requestedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
});
export const ownerExportsSchema = z.array(ownerExportSchema);
export type OwnerPrivacyStatus = z.infer<typeof ownerPrivacyStatusSchema>;
export type OwnerActionChallenge = z.infer<typeof ownerActionChallengeSchema>;
export type OwnerExport = z.infer<typeof ownerExportSchema>;
