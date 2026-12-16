import type { AccountLinkDeliveries } from "@codomain/identity/composition";
import type { OperationStore } from "@codomain/operations";
import { executeClaimed } from "@codomain/operations";
import {
  renderAccountLinkTemplate,
  type MailSubmissionContext,
} from "@codomain/communications/composition";

type LinkMessage = NonNullable<
  Awaited<ReturnType<AccountLinkDeliveries["pendingMessage"]>>
>;

export function accountLinkMail(panelOrigin: string, link: LinkMessage) {
  const page = new URL("/account", panelOrigin);
  page.hash = new URLSearchParams({
    action: link.purpose,
    token: link.secret,
  }).toString();
  return {
    to: link.to,
    ...renderAccountLinkTemplate(link.language, link.purpose, page),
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
