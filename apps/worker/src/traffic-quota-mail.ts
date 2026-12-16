import {
  readNotificationPreference,
  type readQuotaMail,
} from "@codomain/communications/composition";
import { readCustomerAlertRecipient } from "@codomain/identity/composition";

const quotaNames = {
  en: {
    traffic: { site: "Site traffic quota", pool: "Account traffic pool" },
    storage: { site: "Site storage quota", pool: "Account storage pool" },
  },
  tr: {
    traffic: { site: "Site trafik kotası", pool: "Hesap trafik havuzu" },
    storage: { site: "Site depolama kotası", pool: "Hesap depolama havuzu" },
  },
} as const;

export async function submitTrafficQuotaMail(
  manager: Parameters<typeof readQuotaMail>[0],
  mail: NonNullable<Awaited<ReturnType<typeof readQuotaMail>>>,
  send: (
    message: {
      to: string;
      subject: string;
      text: string;
      messageId: string;
    },
    recipient: { email: string; language: "en" | "tr" },
  ) => Promise<"sent" | "failed" | "transient">,
) {
  const recipient = await readCustomerAlertRecipient(manager, mail.accountId);
  if (!recipient) return "skipped";
  const { quota } = mail;
  const type = quota.threshold === 100 ? "quota-exhausted" : "quota-warning";
  const preference = await readNotificationPreference(
    manager,
    mail.accountId,
    type,
    "email",
  );
  if (!preference.enabled) return "skipped";

  const format = new Intl.NumberFormat(recipient.language);
  const percent = new Intl.NumberFormat(recipient.language, {
    style: "percent",
  }).format(quota.threshold / 100);
  const bytes = `${format.format(BigInt(quota.usedBytes))} / ${format.format(BigInt(quota.limitBytes))}`;
  const scope = quotaNames[recipient.language][quota.resource][quota.scope];
  const subject =
    recipient.language === "tr"
      ? `Codomain: ${scope} ${percent} eşiğine ulaştı`
      : `Codomain: ${scope} reached ${percent}`;
  const text =
    recipient.language === "tr"
      ? `Kullanım (bayt): ${bytes}.\nKullanım ayrıntıları için Codomain kontrol panelini açın.`
      : `Usage (bytes): ${bytes}.\nOpen the Codomain Dashboard for usage details.`;
  return send(
    {
      to: recipient.email,
      subject,
      text,
      messageId: `<${mail.id}@codomain.invalid>`,
    },
    recipient,
  );
}
