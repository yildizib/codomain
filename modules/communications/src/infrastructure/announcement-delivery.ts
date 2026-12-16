import { randomUUID } from "node:crypto";
import { MoreThan, type EntityManager } from "typeorm";
import { renderMailTemplate } from "../domain/mail-template.js";
import {
  announcementCandidates,
  type AnnouncementAudienceReaders,
} from "./announcement-audience.js";
import { readAnnouncementContent } from "./announcement-drafts.js";
import {
  announcementRecipient,
  announcementRelease,
  lockDueAnnouncement,
  type AnnouncementReleaseRow,
} from "./announcement-schedule.js";
import { readNotificationPreference } from "./customer-notification-preferences.js";

async function* deliveryCandidates(
  manager: EntityManager,
  readers: AnnouncementAudienceReaders,
  release: AnnouncementReleaseRow,
  now: Date,
) {
  const { targeting, audience } = release.settings;
  if (targeting === "dynamic") {
    yield* announcementCandidates(manager, readers, audience, now);
    return;
  }
  const recipients = manager.getRepository(announcementRecipient);
  let after: string | undefined;
  for (;;) {
    const frozen = await recipients.find({
      where: {
        announcementId: release.id,
        ...(after && { accountId: MoreThan(after) }),
      },
      select: { accountId: true },
      order: { accountId: "ASC" },
      take: 100,
    });
    const last = frozen.at(-1);
    if (!last) return;
    const current = await readers.listAnnouncementCandidates(
      manager,
      { accounts: frozen.map(({ accountId }) => accountId) },
      now,
    );
    for (const candidate of current) {
      if (!audience.statuses || audience.statuses.includes(candidate.status))
        yield candidate;
    }
    if (frozen.length < 100) return;
    after = last.accountId;
  }
}

export function prepareDueAnnouncement(
  manager: EntityManager,
  readers: AnnouncementAudienceReaders,
  now: Date,
  recordIntent: (
    transaction: EntityManager,
    operationId: string,
    createdAt: Date,
  ) => Promise<void>,
) {
  return manager.transaction(async (transaction) => {
    const release = await lockDueAnnouncement(transaction, now);
    if (!release) return undefined;
    const recipients = transaction.getRepository(announcementRecipient);
    const dashboardUpdates: string[] = [];
    for await (const { accountId, language } of deliveryCandidates(
      transaction,
      readers,
      release,
      now,
    )) {
      const [dashboard, email] = await Promise.all([
        readNotificationPreference(
          transaction,
          accountId,
          "announcement",
          "dashboard",
        ),
        readNotificationPreference(
          transaction,
          accountId,
          "announcement",
          "email",
        ),
      ]);
      const dashboardAt =
        dashboard.enabled && release.settings.channels.includes("dashboard")
          ? now
          : null;
      const emailOperationId =
        email.enabled && release.settings.channels.includes("email")
          ? randomUUID()
          : null;
      const state = {
        announcementId: release.id,
        accountId,
        dashboardAt,
        language,
        emailOperationId,
        emailStatus: emailOperationId ? ("queued" as const) : null,
        emailVersion: emailOperationId ? release.version : null,
        emailLanguage: emailOperationId ? language : null,
      };
      if (release.settings.targeting === "static")
        await recipients.update(
          { announcementId: release.id, accountId },
          state,
        );
      else await recipients.insert(state);
      if (emailOperationId)
        await recordIntent(transaction, emailOperationId, now);
      if (dashboardAt) dashboardUpdates.push(accountId);
    }
    await transaction
      .getRepository(announcementRelease)
      .update(release.id, { preparedAt: now });
    return dashboardUpdates;
  });
}

export function readQueuedAnnouncementEmail(
  manager: EntityManager,
  operationId: string,
) {
  return manager.getRepository(announcementRecipient).findOneBy({
    emailOperationId: operationId,
    emailStatus: "queued",
  });
}

export async function renderQueuedAnnouncementEmail(
  manager: EntityManager,
  readers: Pick<AnnouncementAudienceReaders, "listAnnouncementCandidates">,
  operationId: string,
  now: Date,
): Promise<
  | {
      accountId: string;
      email: string;
      language: "en" | "tr";
      mail: { to: string; subject: string; text: string; html: string };
    }
  | undefined
> {
  const queued = await readQueuedAnnouncementEmail(manager, operationId);
  if (!queued) return undefined;
  const release = await manager
    .getRepository(announcementRelease)
    .findOneByOrFail({ id: queued.announcementId });
  if (now >= release.endsAt) return undefined;
  const [candidates, emailPreference] = await Promise.all([
    readers.listAnnouncementCandidates(
      manager,
      { accounts: [queued.accountId] },
      now,
    ),
    readNotificationPreference(
      manager,
      queued.accountId,
      "announcement",
      "email",
    ),
  ]);
  const recipient = candidates[0];
  const statuses = release.settings.audience.statuses;
  if (
    !recipient ||
    !emailPreference.enabled ||
    (statuses && !statuses.includes(recipient.status))
  )
    return undefined;
  const { translations } = await readAnnouncementContent(
    manager,
    release.id,
    queued.emailVersion ?? release.version,
  );
  const language = translations[recipient.language] ? recipient.language : "en";
  const content = translations[language] ?? translations.en;
  const mail = renderMailTemplate(
    {
      subject: "{{title}}",
      text: "{{title}}\n\n{{body}}",
      html: '<h1>{{title}}</h1><p style="white-space: pre-wrap">{{body}}</p>',
    },
    content,
  );
  return { ...recipient, language, mail: { to: recipient.email, ...mail } };
}

export async function finishAnnouncementEmail(
  manager: EntityManager,
  operationId: string,
  status: "sent" | "failed" | "skipped",
  language?: "en" | "tr",
) {
  await manager
    .getRepository(announcementRecipient)
    .update(
      { emailOperationId: operationId, emailStatus: "queued" },
      { emailStatus: status, ...(language && { emailLanguage: language }) },
    );
}
