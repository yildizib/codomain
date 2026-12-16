import { readFileSync } from "node:fs";
import type { AccountLinkDeliveries } from "@codomain/identity/composition";
import type { OperationStore } from "@codomain/operations";
import { executeClaimed } from "@codomain/operations";
import type { MailSubmissionContext } from "@codomain/communications/composition";

type LinkMessage = NonNullable<
  Awaited<ReturnType<AccountLinkDeliveries["pendingMessage"]>>
>;

function accountLinkTemplate(
  language: LinkMessage["language"],
  purpose: LinkMessage["purpose"],
) {
  const catalog: unknown = JSON.parse(
    readFileSync(
      new URL(
        `../../../templates/${language}/account-links.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
  if (!catalog || typeof catalog !== "object" || !(purpose in catalog)) {
    throw new Error("Missing account link mail template.");
  }
  const template: unknown = Object.getOwnPropertyDescriptor(
    catalog,
    purpose,
  )?.value;
  if (
    !template ||
    typeof template !== "object" ||
    !("subject" in template) ||
    typeof template.subject !== "string" ||
    !("message" in template) ||
    typeof template.message !== "string"
  ) {
    throw new Error("Invalid account link mail template.");
  }
  return { subject: template.subject, message: template.message };
}

export function accountLinkMail(panelOrigin: string, link: LinkMessage) {
  const template = accountLinkTemplate(link.language, link.purpose);
  const page = new URL("/account", panelOrigin);
  page.hash = new URLSearchParams({
    action: link.purpose,
    token: link.secret,
  }).toString();
  return {
    to: link.to,
    subject: template.subject,
    text: `${template.message}\n\n${page.href}`,
  };
}

export async function deliverAccountLink(
  id: string,
  jobs: OperationStore,
  deliveries: Pick<
    AccountLinkDeliveries,
    "owns" | "pendingMessage" | "discard"
  >,
  send: (
    message: ReturnType<typeof accountLinkMail>,
    context: MailSubmissionContext,
  ) => Promise<void>,
  panelOrigin: string,
  now: () => Date,
) {
  if (!(await deliveries.owns(id))) return "skipped";
  return executeClaimed(
    jobs,
    id,
    async () => {
      const link = await deliveries.pendingMessage(id, now());
      if (link)
        await send(accountLinkMail(panelOrigin, link), {
          accountId: link.accountId,
          language: link.language,
          template: link.purpose,
        });
      await deliveries.discard(id);
    },
    now(),
  );
}
