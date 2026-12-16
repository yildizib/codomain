import type { PostgresSignInActivity } from "@codomain/identity/composition";
import { executeClaimed, type OperationStore } from "@codomain/operations";
import type { MailSubmissionContext } from "@codomain/communications/composition";

const copy = {
  en: {
    device: "New device signed in to Codomain",
    failure: "Repeated failed Codomain sign-in attempts",
    review: "Review sign-ins and end sessions in your Codomain account.",
  },
  tr: {
    device: "Codomain hesabınıza yeni bir cihaz giriş yaptı",
    failure: "Tekrarlanan başarısız Codomain giriş denemeleri",
    review:
      "Girişleri incelemek ve oturumları sonlandırmak için Codomain hesabınızı ziyaret edin.",
  },
};

export function deliverSignInAlert(
  id: string,
  jobs: OperationStore,
  alerts: Pick<PostgresSignInActivity, "pendingAlert">,
  send: (
    message: {
      to: string;
      subject: string;
      text: string;
    },
    context: MailSubmissionContext,
  ) => Promise<void>,
  origin: string,
) {
  return executeClaimed(
    jobs,
    id,
    async () => {
      const alert = await alerts.pendingAlert(id);
      if (!alert) return;
      const message = copy[alert.language];
      const subject =
        alert.kind === "new-device" ? message.device : message.failure;
      const { recordedAt, ip, device, browser } = alert.activity;
      const date = new Intl.DateTimeFormat(alert.language, {
        dateStyle: "medium",
        timeStyle: "long",
        timeZone: "UTC",
      }).format(recordedAt);
      const url = new URL("/account", origin);
      await send(
        {
          to: alert.email,
          subject,
          text: `${subject}\n${date} · ${ip} · ${device} · ${browser}\n\n${message.review}\n${url.href}`,
        },
        {
          accountId: alert.accountId,
          language: alert.language,
          template: "customer-sign-in-alert",
        },
      );
    },
    new Date(),
  );
}
