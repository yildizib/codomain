import { z } from "zod";

export const adminAnnouncementRoutes = {
  drafts: "admin/announcements",
  versions: "admin/announcements/versions",
  audience: "admin/announcements/audience",
  schedule: "admin/announcements/schedule",
  manage: "admin/announcements/manage",
  report: "admin/announcements/report",
  csv: "admin/announcements/report.csv",
} as const;

const announcementTranslationSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[^\r\n]+$/),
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

const announcementPlacementSchema = z.enum([
  "notification",
  "banner",
  "modal",
  "toast",
]);
export const announcementScheduleSchema = z
  .strictObject({
    id: z.uuid(),
    version: revision,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    targeting: z.enum(["dynamic", "static"]),
    audience: announcementAudienceSchema,
    channels: z
      .array(z.enum(["dashboard", "email"]))
      .min(1)
      .max(2),
    placements: z.array(announcementPlacementSchema).min(1).max(4),
    dismissible: z.strictObject({ banner: z.boolean(), modal: z.boolean() }),
  })
  .refine(({ startsAt, endsAt }) => Date.parse(startsAt) < Date.parse(endsAt))
  .refine(
    ({ channels, placements }) =>
      new Set(channels).size === channels.length &&
      new Set(placements).size === placements.length,
  );
export type AnnouncementSchedule = z.infer<typeof announcementScheduleSchema>;
export const announcementScheduledSchema = z.strictObject({
  id: z.uuid(),
  version: revision,
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  frozenRecipients: z.int().nonnegative().nullable(),
});

export const customerAnnouncementsRoute = "account/announcements";
export const customerAnnouncementsSchema = z.array(
  z.strictObject({
    id: z.uuid(),
    version: revision,
    severity: announcementContentSchema.shape.severity,
    title: announcementTranslationSchema.shape.title,
    body: announcementTranslationSchema.shape.body,
    placements: z.array(announcementPlacementSchema),
    dismissible: announcementScheduleSchema.shape.dismissible,
    endsAt: z.iso.datetime(),
    readAt: z.iso.datetime().nullable(),
    dismissedPlacements: z.array(announcementPlacementSchema),
    resurfaced: z.int().nonnegative(),
  }),
);
export type AnnouncementPlacement = z.infer<typeof announcementPlacementSchema>;
export type CustomerAnnouncement = z.infer<
  typeof customerAnnouncementsSchema
>[number];
export const customerAnnouncementCommandSchema = z.discriminatedUnion(
  "action",
  [
    z.strictObject({
      id: z.uuid(),
      version: revision,
      action: z.literal(["view", "read"]),
    }),
    z.strictObject({
      id: z.uuid(),
      version: revision,
      action: z.literal("dismiss"),
      placement: announcementPlacementSchema,
    }),
  ],
);
export type CustomerAnnouncementCommand = z.infer<
  typeof customerAnnouncementCommandSchema
>;

export const announcementManagementSchema = z.strictObject({
  id: z.uuid(),
  version: revision,
  action: z.enum(["apply-version", "resurface", "mark-unread", "resend-email"]),
});
export type AnnouncementManagement = z.infer<
  typeof announcementManagementSchema
>;
export const announcementManagementResultSchema = z.strictObject({
  affected: z.int().nonnegative(),
});
export const announcementReportInputSchema = z.strictObject({ id: z.uuid() });
const count = z.int().nonnegative();
const metrics = {
  views: count,
  reads: count,
  dismissals: count,
  emailSent: count,
  emailFailed: count,
  emailSkipped: count,
  emailPending: count,
};
export const announcementReportSchema = z.strictObject({
  targets: count,
  dashboardDelivered: count,
  dashboardVersion: revision,
  emailEnabled: z.boolean(),
  endsAt: z.iso.datetime(),
  readRate: z.number().min(0).max(1),
  ...metrics,
  breakdown: z.array(
    z.strictObject({
      version: revision,
      language: z.enum(["en", "tr"]),
      ...metrics,
    }),
  ),
});
export type AnnouncementReport = z.infer<typeof announcementReportSchema>;
