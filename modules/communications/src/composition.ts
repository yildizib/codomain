import { SmtpSettings1765756805200 } from "./infrastructure/1765756805200-smtp-settings.js";
import { smtpSettings } from "./infrastructure/smtp-settings-store.js";
import { NotificationPreferences1765756806710 } from "./infrastructure/1765756806710-notification-preferences.js";
import { CustomerNotification1765756806720 } from "./infrastructure/1765756806720-customer-notification.js";
import { customerNotifications } from "./infrastructure/customer-notification-inbox.js";
export {
  notificationUpdatesChannel,
  pruneNotifications,
  readNotificationInbox,
  recordQuotaNotification,
  updateNotificationInbox,
} from "./infrastructure/customer-notification-inbox.js";
import { customerNotificationPreferences } from "./infrastructure/customer-notification-preferences.js";
export {
  readNotificationPreference,
  readNotificationPreferences,
  saveNotificationPreference,
} from "./infrastructure/customer-notification-preferences.js";

export { createAdminSmtpSettingsCipher } from "./infrastructure/admin-smtp-settings.js";
export {
  createAdminSmtpMail,
  sendWithAdminSmtp,
} from "./infrastructure/admin-smtp-mail.js";
export {
  activateSmtpForSetup,
  PostgresSmtpSettings,
} from "./infrastructure/smtp-settings-store.js";

export const communicationsPersistence = {
  entities: [
    smtpSettings,
    customerNotificationPreferences,
    customerNotifications,
  ],
  migrations: [
    SmtpSettings1765756805200,
    NotificationPreferences1765756806710,
    CustomerNotification1765756806720,
  ],
};
