type ChannelPolicy = "required" | "on" | "off";
type NotificationChannel = "dashboard" | "email";
const policy = {
  security: { dashboard: "required", email: "required" },
  "account-deletion": { dashboard: "required", email: "required" },
  "quota-warning": { dashboard: "on", email: "on" },
  "quota-exhausted": { dashboard: "required", email: "required" },
  "archive-ready": { dashboard: "required", email: "required" },
  maintenance: { dashboard: "on", email: "on" },
  publication: { dashboard: "on", email: "off" },
  announcement: { dashboard: "on", email: "off" },
  "usage-summary": { dashboard: "on", email: "off" },
} as const satisfies Record<string, Record<NotificationChannel, ChannelPolicy>>;

export function resolveNotificationPreference(
  type: keyof typeof policy,
  channel: NotificationChannel,
  override?: boolean,
) {
  const value = policy[type][channel];
  return {
    required: value === "required",
    enabled: value === "required" || (override ?? value === "on"),
  };
}
