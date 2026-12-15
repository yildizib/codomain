import type { PostgresLoginChallenges } from "@codomain/identity/composition";
import { executeClaimed, type OperationStore } from "@codomain/operations";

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

export function deliverLoginCode(
  id: string,
  jobs: OperationStore,
  deliveries: Pick<PostgresLoginChallenges, "pendingCode" | "discard">,
  send: (message: {
    to: string;
    subject: string;
    text: string;
  }) => Promise<void>,
  now: () => Date,
) {
  return executeClaimed(
    jobs,
    id,
    async () => {
      const code = await deliveries.pendingCode(id, now());
      if (code) {
        const message = copy[code.language];
        await send({
          to: code.email,
          subject: message.subject,
          text: `${message.message}\n\n${code.code}`,
        });
      }
      await deliveries.discard(id);
    },
    now(),
  );
}
