import { z } from "zod";

export const notificationTypes = [
  "security",
  "account-deletion",
  "quota-warning",
  "quota-exhausted",
  "archive-ready",
  "maintenance",
  "publication",
  "announcement",
  "usage-summary",
] as const;

export const notificationPreferenceChangeSchema = z.strictObject({
  type: z.enum(notificationTypes),
  channel: z.enum(["dashboard", "email"]),
  enabled: z.boolean(),
});

export type NotificationPreferenceChange = z.infer<
  typeof notificationPreferenceChangeSchema
>;
export type NotificationType = NotificationPreferenceChange["type"];
export type NotificationChannel = NotificationPreferenceChange["channel"];

export const notificationPreferencesRoute = "account/notification-preferences";
export const notificationPreferencesSchema = z.array(
  notificationPreferenceChangeSchema.extend({ required: z.boolean() }),
);

export const notificationInboxRoute = "account/notifications";
export const notificationRetentionRoute = "admin/notification-retention";
export const notificationRetentionSchema = z.strictObject({
  days: z.int().min(1).max(3650),
});
export const customerActivityRoute = "account/activity";
export const customerActivitySchema = z.array(
  z.strictObject({
    id: z.uuid(),
    siteId: z.uuid(),
    channel: z.enum(["panel", "mcp"]),
    action: z.string(),
    outcome: z.enum(["completed", "blocked"]),
    occurredAt: z.iso.datetime(),
  }),
);
export const notificationInboxCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("read-all") }),
  z.strictObject({ action: z.literal("read"), id: z.uuid() }),
  z.strictObject({ action: z.literal("delete"), id: z.uuid() }),
]);
export type NotificationInboxCommand = z.infer<
  typeof notificationInboxCommandSchema
>;
export const quotaNotificationSchema = z.strictObject({
  resource: z.enum(["traffic", "storage"]),
  scope: z.enum(["site", "pool"]),
  siteId: z.uuid().nullable(),
  threshold: z.literal([80, 90, 100]),
  usedBytes: z.string().regex(/^\d+$/),
  limitBytes: z.string().regex(/^\d+$/),
});
export type QuotaNotification = z.infer<typeof quotaNotificationSchema>;
const notificationFields = {
  id: z.uuid(),
  occurredAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
};
export const notificationInboxSchema = z.strictObject({
  unread: z.int().nonnegative(),
  notifications: z.array(
    z.union([
      z.strictObject({ ...notificationFields, quota: quotaNotificationSchema }),
      z.strictObject({ ...notificationFields, archiveId: z.uuid() }),
      z.strictObject({
        ...notificationFields,
        supportStarted: z.literal(true),
      }),
      z.strictObject({
        ...notificationFields,
        suspensionScope: z.enum(["account", "site"]),
      }),
      z.strictObject({
        ...notificationFields,
        administrativeKind: z.enum([
          "account-deletion-scheduled",
          "account-deletion-cancelled",
          "site-deletion-scheduled",
          "site-deletion-cancelled",
          "sessions-ended",
          "password-renewal-required",
          "mcp-tokens-revoked",
        ]),
      }),
    ]),
  ),
});
