import { criticalJobsNeedAttention } from "@codomain/operations/composition";
import { readOperatorAlertRecipients } from "@codomain/identity/composition";
import {
  submitConfiguredMailWithReceipt,
  trackMailSubmission,
} from "@codomain/communications/composition";
import type { Redis } from "ioredis";
import type { AdminSmtpSettings } from "@codomain/contracts/admin";

export async function deliverOperatorAlerts(
  manager: Parameters<typeof criticalJobsNeedAttention>[0],
  redis: Redis,
  readSmtp: () => Promise<AdminSmtpSettings | undefined>,
  now: Date,
  panelOrigin: string,
) {
  if (!(await criticalJobsNeedAttention(manager, now))) return;
  const smtp = await readSmtp();
  if (!smtp) return;
  const recipients = await readOperatorAlertRecipients(manager);
  const health = new URL("/admin", panelOrigin).href;
  const results = await Promise.allSettled(
    recipients.map(async (operator) => {
      const key = `codomain:operator-alert:critical-jobs:${operator.id}`;
      // A failed or ambiguous submission can retry after a short cooldown.
      if (!(await redis.set(key, "pending", "EX", 300, "NX"))) return;
      const turkish = operator.language === "tr";
      const { outcome } = await trackMailSubmission(
        manager,
        operator.email,
        { language: operator.language, template: "operator-alert" },
        (messageId) =>
          submitConfiguredMailWithReceipt(
            {
              ...smtp,
              connectionTimeoutMs: Math.min(smtp.connectionTimeoutMs, 2000),
            },
            {
              to: operator.email,
              messageId,
              subject: turkish
                ? "Codomain kritik iş uyarısı"
                : "Codomain critical job alert",
              text: turkish
                ? `Kritik işler inceleme gerektiriyor. Sistem sağlığını kontrol edin: ${health}`
                : `Critical jobs require attention. Check operator health: ${health}`,
            },
          ),
      );
      if (outcome !== "sent")
        throw new Error("Operator alert was not accepted.");
      await redis.expire(key, 86_400);
    }),
  );
  if (results.some(({ status }) => status === "rejected"))
    throw new Error("Unable to deliver one or more operator alerts.");
}
