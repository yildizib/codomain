import type { PostgresLoginChallenges } from "@codomain/identity/composition";
import { executeClaimed, type OperationStore } from "@codomain/operations";
import type { MailSubmissionContext } from "@codomain/communications/composition";

const copy = {
  en: {
    subject: "Codomain sign-in code",
    message:
      "Enter this code to sign in to Codomain. It expires in five minutes.",
  },
  tr: {
    subject: "Codomain giriş kodu",
    message:
      "Codomain'e giriş yapmak için bu kodu girin. Kodun süresi beş dakikadır.",
  },
};
const ownerActionCopy = {
  en: {
    "schedule-deletion": "schedule your account for deletion",
    "cancel-deletion": "cancel your account deletion",
    export: "request your data export",
  },
  tr: {
    "schedule-deletion": "hesap silme işlemini başlatmak",
    "cancel-deletion": "hesap silme işlemini iptal etmek",
    export: "verilerinizin dışa aktarılmasını istemek",
  },
};

export function deliverLoginCode(
  id: string,
  jobs: OperationStore,
  deliveries: Pick<PostgresLoginChallenges, "pendingCode" | "discard">,
  send: (
    message: {
      to: string;
      subject: string;
      text: string;
    },
    context: MailSubmissionContext,
  ) => Promise<void>,
  now: () => Date,
) {
  return executeClaimed(
    jobs,
    id,
    async () => {
      const code = await deliveries.pendingCode(id, now());
      if (code) {
        const language = code.language;
        const message = code.purpose
          ? language === "tr"
            ? {
                subject: "Codomain gizlilik işlemi kodu",
                message: `${ownerActionCopy.tr[code.purpose]} için bu kodu girin. Kod beş dakika geçerlidir.`,
              }
            : {
                subject: "Codomain privacy action code",
                message: `Enter this code to ${ownerActionCopy.en[code.purpose]}. It expires in five minutes.`,
              }
          : copy[language];
        await send(
          {
            to: code.email,
            subject: message.subject,
            text: `${message.message}\n\n${code.code}`,
          },
          {
            accountId: code.accountId,
            language,
            template: code.purpose
              ? "owner-privacy-code"
              : "customer-sign-in-code",
          },
        );
      }
      await deliveries.discard(id);
    },
    now(),
  );
}
