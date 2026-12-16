import { randomUUID } from "node:crypto";
import type { AnnouncementManagement } from "@codomain/contracts/announcements";
import { IsNull, MoreThan, Not, type EntityManager } from "typeorm";
import type { AnnouncementAudienceReaders } from "./announcement-audience.js";
import {
  announcementDraft,
  announcementVersion,
} from "./announcement-drafts.js";
import {
  announcementRecipient,
  announcementRelease,
  type AnnouncementRecipientRow,
} from "./announcement-schedule.js";
import { readNotificationPreference } from "./customer-notification-preferences.js";

export async function* announcementRecipientPages(
  manager: EntityManager,
  id: string,
) {
  let after: string | undefined;
  for (;;) {
    const rows = await manager.getRepository(announcementRecipient).find({
      where: {
        announcementId: id,
        ...(after && { accountId: MoreThan(after) }),
      },
      order: { accountId: "ASC" },
      take: 100,
    });
    if (!rows.length) return;
    yield rows;
    if (rows.length < 100) return;
    after = rows.at(-1)!.accountId;
  }
}
export async function* dashboardAnnouncementRecipients(
  manager: EntityManager,
  id: string,
) {
  for await (const rows of announcementRecipientPages(manager, id)) {
    yield rows
      .filter(({ dashboardAt }) => Boolean(dashboardAt))
      .map(({ accountId }) => accountId);
  }
}

export function currentAnnouncementEmail(
  row: AnnouncementRecipientRow,
  defaultVersion: number,
) {
  const { emailLanguage, language, emailStatus, emailVersion } = row;
  const actualLanguage = emailLanguage ?? language;
  return emailStatus && actualLanguage
    ? {
        version: emailVersion ?? defaultVersion,
        language: actualLanguage,
        status: emailStatus,
      }
    : undefined;
}

export async function manageAnnouncement(
  manager: EntityManager,
  readers: Pick<AnnouncementAudienceReaders, "listAnnouncementCandidates">,
  recordIntent: (
    transaction: EntityManager,
    id: string,
    createdAt: Date,
  ) => Promise<void>,
  command: AnnouncementManagement,
  now: Date,
) {
  const releases = manager.getRepository(announcementRelease);
  const release = await releases.findOne({
    where: { id: command.id },
    lock: { mode: "pessimistic_write" },
  });
  if (!release) return { status: "missing" } as const;
  if (now >= release.endsAt) return { status: "conflict" } as const;
  if (command.action === "apply-version") {
    const key = { id: command.id, version: command.version };
    if (
      !(await manager.getRepository(announcementDraft).existsBy(key)) &&
      !(await manager.getRepository(announcementVersion).existsBy(key))
    ) {
      return { status: "missing" } as const;
    }
    await releases.update(command.id, { dashboardVersion: command.version });
    return { status: "changed", affected: 1 } as const;
  }
  if (!release.preparedAt || release.dashboardVersion !== command.version) {
    return { status: "conflict" } as const;
  }
  const recipients = manager.getRepository(announcementRecipient);
  const delivered = { announcementId: command.id, dashboardAt: Not(IsNull()) };
  if (command.action === "resurface") {
    const result = await recipients.update(delivered, {
      dismissedAt: null,
      dismissedPlacements: [],
    });
    await releases.increment({ id: command.id }, "resurfaced", 1);
    return { status: "changed", affected: result.affected ?? 0 } as const;
  }
  if (command.action === "mark-unread") {
    const result = await recipients.update(delivered, { readAt: null });
    return { status: "changed", affected: result.affected ?? 0 } as const;
  }
  if (!release.settings.channels.includes("email"))
    return { status: "conflict" } as const;
  let affected = 0;
  for await (const page of announcementRecipientPages(manager, release.id)) {
    const byAccount = new Map(page.map((row) => [row.accountId, row]));
    const candidates = await readers.listAnnouncementCandidates(
      manager,
      { accounts: [...byAccount.keys()] },
      now,
    );
    for (const { accountId, status, language } of candidates) {
      const recipient = byAccount.get(accountId)!;
      if (recipient.emailStatus === "queued" || !recipient.language) continue;
      const statuses = release.settings.audience.statuses;
      if (statuses && !statuses.includes(status)) continue;
      if (
        !(
          await readNotificationPreference(
            manager,
            accountId,
            "announcement",
            "email",
          )
        ).enabled
      )
        continue;
      const previous = currentAnnouncementEmail(recipient, release.version);
      const emailOperationId = randomUUID();
      await recipients.update(
        { announcementId: release.id, accountId },
        {
          emailOperationId,
          emailStatus: "queued",
          emailVersion: release.dashboardVersion,
          emailLanguage: language,
          emailHistory: previous
            ? [...recipient.emailHistory, previous]
            : recipient.emailHistory,
        },
      );
      await recordIntent(manager, emailOperationId, now);
      affected++;
    }
  }
  return { status: "changed", affected } as const;
}
