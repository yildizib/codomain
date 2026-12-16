import { z } from "zod";

export const adminAnnouncementRoutes = {
  drafts: "admin/announcements",
  versions: "admin/announcements/versions",
  audience: "admin/announcements/audience",
} as const;

const announcementTranslationSchema = z.strictObject({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(12_000),
});
export const announcementContentSchema = z.strictObject({
  severity: z.enum(["informational", "maintenance", "warning", "critical"]),
  translations: z.strictObject({
    en: announcementTranslationSchema,
    tr: announcementTranslationSchema.nullable(),
  }),
});
export type AnnouncementContent = z.infer<typeof announcementContentSchema>;

const revision = z.int().min(1).max(2_147_483_647);
export const announcementDraftCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create"),
    content: announcementContentSchema,
  }),
  z.strictObject({
    action: z.literal("edit"),
    id: z.uuid(),
    expectedVersion: revision,
    content: announcementContentSchema,
  }),
  z.strictObject({
    action: z.literal("rollback"),
    id: z.uuid(),
    expectedVersion: revision,
    version: revision,
  }),
]);
export type AnnouncementDraftCommand = z.infer<
  typeof announcementDraftCommandSchema
>;
export const announcementDraftSchema = z.strictObject({
  id: z.uuid(),
  version: revision,
  content: announcementContentSchema,
  updatedAt: z.iso.datetime(),
});
export type AnnouncementDraft = z.infer<typeof announcementDraftSchema>;
export const announcementDraftListSchema = z.array(announcementDraftSchema);
export const announcementVersionsInputSchema = z.strictObject({
  id: z.uuid(),
  before: revision.optional(),
});

export const announcementAccountStatusSchema = z.enum([
  "active",
  "suspended",
  "pending-deletion",
]);
const dateRangeSchema = z
  .strictObject({ from: z.iso.datetime(), through: z.iso.datetime() })
  .refine(({ from, through }) => Date.parse(from) <= Date.parse(through));
const siteCountSchema = z
  .strictObject({ min: z.int().nonnegative(), max: z.int().nonnegative() })
  .refine(({ min, max }) => min <= max);
export const announcementAudienceSchema = z.strictObject({
  accounts: z.array(z.uuid()).min(1).max(100).optional(),
  emails: z.array(z.email()).min(1).max(100).optional(),
  statuses: z.array(announcementAccountStatusSchema).min(1).max(3).optional(),
  languages: z
    .array(z.enum(["en", "tr"]))
    .min(1)
    .max(2)
    .optional(),
  registered: dateRangeSchema.optional(),
  lastSignIn: dateRangeSchema.optional(),
  sites: siteCountSchema.optional(),
  activeSites: siteCountSchema.optional(),
  minimumStoragePercent: z.int().min(1).max(100).optional(),
  minimumTrafficPercent: z.int().min(1).max(100).optional(),
  usedMcpSince: z.iso.datetime().optional(),
});
export type AnnouncementAudience = z.infer<typeof announcementAudienceSchema>;
export const announcementAudiencePreviewSchema = z.strictObject({
  matched: z.int().nonnegative(),
  dashboard: z.int().nonnegative(),
  email: z.int().nonnegative(),
  sample: z
    .array(
      z.strictObject({
        accountId: z.uuid(),
        email: z.email(),
        language: z.enum(["en", "tr"]),
        status: announcementAccountStatusSchema,
        dashboardEnabled: z.boolean(),
        emailEnabled: z.boolean(),
      }),
    )
    .max(50),
});
export type AnnouncementAudiencePreview = z.infer<
  typeof announcementAudiencePreviewSchema
>;
