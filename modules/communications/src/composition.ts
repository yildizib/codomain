import { SmtpSettings1765756805200 } from "./infrastructure/1765756805200-smtp-settings.js";
import { smtpSettings } from "./infrastructure/smtp-settings-store.js";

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
  entities: [smtpSettings],
  migrations: [SmtpSettings1765756805200],
};
