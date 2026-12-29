import { SmtpSettings1765756805200 } from "./infrastructure/migrations/1765756805200-smtp-settings.js";
import { smtpSettings } from "./infrastructure/smtp-settings-store.js";
import { NotificationPreferences1765756806710 } from "./infrastructure/migrations/1765756806710-notification-preferences.js";
import { CustomerNotification1765756806720 } from "./infrastructure/migrations/1765756806720-customer-notification.js";
import { customerNotifications } from "./infrastructure/customer-notification-inbox.js";
import { QuotaMail1765756806750 } from "./infrastructure/migrations/1765756806750-quota-mail.js";
import { quotaNotificationMail } from "./infrastructure/quota-notification-mail.js";
import { NotificationRetention1765756806770 } from "./infrastructure/migrations/1765756806770-notification-retention.js";
import { ArchiveReadyNotification1765756806840 } from "./infrastructure/migrations/1765756806840-archive-ready-notification.js";
import { SupportNotification1765756806890 } from "./infrastructure/migrations/1765756806890-support-notification.js";
import { SuspensionNotification1765756806920 } from "./infrastructure/migrations/1765756806920-suspension-notification.js";
import { AdministrativeNotification1765756806970 } from "./infrastructure/migrations/1765756806970-administrative-notification.js";
import { notificationRetention } from "./infrastructure/notification-retention.js";
import { MailDelivery1765756807070 } from "./infrastructure/migrations/1765756807070-mail-delivery.js";
import { MailSubmission1765756807080 } from "./infrastructure/migrations/1765756807080-mail-submission.js";
import { mailSubmission } from "./infrastructure/mail-submission.js";
import { AnnouncementDrafts1765756807090 } from "./infrastructure/migrations/1765756807090-announcement-drafts.js";
import {
  announcementDraft,
  announcementVersion,
} from "./infrastructure/announcement-drafts.js";
export {
  listAnnouncementDrafts,
  listAnnouncementVersions,
  saveAnnouncementDraft,
} from "./infrastructure/announcement-drafts.js";
export {
  previewAnnouncementAudience,
  type AnnouncementAudienceReaders,
} from "./infrastructure/announcement-audience.js";
import { AnnouncementDelivery1765756807100 } from "./infrastructure/migrations/1765756807100-announcement-delivery.js";
import { AnnouncementHistory1765756807110 } from "./infrastructure/migrations/1765756807110-announcement-history.js";
import {
  announcementRecipient,
  announcementRelease,
} from "./infrastructure/announcement-schedule.js";
export { scheduleAnnouncement } from "./infrastructure/announcement-schedule.js";
export {
  dashboardAnnouncementRecipients,
  manageAnnouncement,
} from "./infrastructure/announcement-management.js";
export {
  openAnnouncementCsv,
  readAnnouncementReport,
} from "./infrastructure/announcement-report.js";
export {
  listCustomerAnnouncements,
  updateCustomerAnnouncement,
} from "./infrastructure/customer-announcements.js";
export {
  prepareDueAnnouncement,
  readQueuedAnnouncementEmail,
  renderQueuedAnnouncementEmail,
  finishAnnouncementEmail,
} from "./infrastructure/announcement-delivery.js";
export {
  trackMailSubmission,
  readMailSubmissionHistory,
  pruneMailSubmissions,
  type MailSubmissionContext,
} from "./infrastructure/mail-submission.js";
import { quotaMailAttempt } from "./infrastructure/quota-mail-attempt.js";
import { mailDeliveryPolicy } from "./infrastructure/mail-delivery-policy.js";
export {
  readMailDeliveryPolicy,
  saveMailDeliveryPolicy,
} from "./infrastructure/mail-delivery-policy.js";
export { startQuotaMailAttempt } from "./infrastructure/quota-mail-attempt.js";
export {
  readNotificationRetention,
  saveNotificationRetention,
} from "./infrastructure/notification-retention.js";
export {
  completeQuotaMail,
  pruneQuotaMail,
  queueDueQuotaMail,
  readQuotaMail,
  readQuotaMailHistory,
  quotaMailExpired,
  recordQuotaMail,
  resendFailedQuotaMail,
} from "./infrastructure/quota-notification-mail.js";
export {
  notificationUpdatesChannel,
  pruneNotifications,
  readNotificationInbox,
  recordQuotaNotification,
  recordArchiveReadyNotification,
  recordSupportStartedNotification,
  readSupportStartedRecipient,
  recordSuspensionNotification,
  readSuspensionRecipient,
  recordAdministrativeNotification,
  readAdministrativeRecipient,
  updateNotificationInbox,
} from "./infrastructure/customer-notification-inbox.js";
import { customerNotificationPreferences } from "./infrastructure/customer-notification-preferences.js";
export {
  readNotificationPreference,
  readNotificationPreferences,
  readScopedNotificationPreferences,
  restoreNotificationPreferences,
  saveNotificationPreference,
} from "./infrastructure/customer-notification-preferences.js";

export { createAdminSmtpSettingsCipher } from "./infrastructure/admin-smtp-settings.js";
export {
  createAdminSmtpMail,
  verifyConfiguredSmtp,
  sendWithAdminSmtp,
  submitConfiguredMail,
  submitConfiguredMailWithReceipt,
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
    quotaNotificationMail,
    notificationRetention,
    quotaMailAttempt,
    mailDeliveryPolicy,
    mailSubmission,
    announcementDraft,
    announcementVersion,
    announcementRelease,
    announcementRecipient,
  ],
  migrations: [
    SmtpSettings1765756805200,
    NotificationPreferences1765756806710,
    CustomerNotification1765756806720,
    QuotaMail1765756806750,
    NotificationRetention1765756806770,
    ArchiveReadyNotification1765756806840,
    SupportNotification1765756806890,
    SuspensionNotification1765756806920,
    AdministrativeNotification1765756806970,
    MailDelivery1765756807070,
    MailSubmission1765756807080,
    AnnouncementDrafts1765756807090,
    AnnouncementDelivery1765756807100,
    AnnouncementHistory1765756807110,
  ],
};
export {
  previewAccountLinkTemplate,
  renderAccountLinkTemplate,
} from "./infrastructure/account-link-template.js";
export { holdRestoredMail } from "./infrastructure/restore-delivery.js";
