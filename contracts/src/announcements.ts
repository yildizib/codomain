import { z } from "zod";

export const adminAnnouncementRoutes = {
  drafts: "admin/announcements",
  versions: "admin/announcements/versions",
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
