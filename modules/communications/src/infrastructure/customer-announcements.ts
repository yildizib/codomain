import type {
  CustomerAnnouncement,
  CustomerAnnouncementCommand,
} from "@codomain/contracts/announcements";
import {
  In,
  IsNull,
  LessThanOrEqual,
  MoreThan,
  Not,
  type EntityManager,
} from "typeorm";
import { readAnnouncementContent } from "./announcement-drafts.js";
import {
  announcementRecipient,
  announcementRelease,
  type AnnouncementEngagement,
  type AnnouncementRecipientRow,
} from "./announcement-schedule.js";
import { readNotificationPreference } from "./customer-notification-preferences.js";

function active(now: Date) {
  return {
    startsAt: LessThanOrEqual(now),
    endsAt: MoreThan(now),
    preparedAt: Not(IsNull()),
  };
}

export async function listCustomerAnnouncements(
  manager: EntityManager,
  accountId: string,
  language: "en" | "tr",
  now: Date,
): Promise<CustomerAnnouncement[]> {
  const preference = await readNotificationPreference(
    manager,
    accountId,
    "announcement",
    "dashboard",
  );
  if (!preference.enabled) return [];
  const releases = await manager
    .getRepository(announcementRelease)
    .find({ where: active(now) });
  if (!releases.length) return [];
  const revisions = new Map(releases.map((release) => [release.id, release]));
  const targets = await manager.getRepository(announcementRecipient).find({
    where: {
      accountId,
      dashboardAt: Not(IsNull()),
      announcementId: In([...revisions.keys()]),
    },
    order: { dashboardAt: "DESC", announcementId: "ASC" },
    take: 100,
  });
  return Promise.all(
    targets.map(async (target) => {
      const release = revisions.get(target.announcementId)!;
      const { severity, translations } = await readAnnouncementContent(
        manager,
        release.id,
        release.dashboardVersion,
      );
      return {
        id: release.id,
        version: release.dashboardVersion,
        severity,
        ...(translations[language] ?? translations.en),
        placements: release.settings.placements,
        dismissible: release.settings.dismissible,
        endsAt: release.endsAt.toISOString(),
        readAt: target.readAt?.toISOString() ?? null,
        dismissedPlacements: target.dismissedPlacements,
        resurfaced: release.resurfaced,
      };
    }),
  );
}

export function updateCustomerAnnouncement(
  manager: EntityManager,
  accountId: string,
  command: CustomerAnnouncementCommand,
  now: Date,
  language: "en" | "tr",
) {
  return manager.transaction(async (transaction) => {
    if (
      !(
        await readNotificationPreference(
          transaction,
          accountId,
          "announcement",
          "dashboard",
        )
      ).enabled
    ) {
      return false;
    }
    const release = await transaction
      .getRepository(announcementRelease)
      .findOne({
        where: {
          ...active(now),
          id: command.id,
          dashboardVersion: command.version,
        },
        lock: { mode: "pessimistic_read" },
      });
    if (!release) return false;
    const targets = transaction.getRepository(announcementRecipient);
    const key = { accountId, announcementId: command.id };
    const target = await targets.findOne({
      where: { ...key, dashboardAt: Not(IsNull()) },
      lock: { mode: "pessimistic_write" },
    });
    if (!target) return false;
    const updated: Partial<AnnouncementRecipientRow> = {};
    if (command.action === "dismiss") {
      const { placement } = command;
      if (!release.settings.placements.includes(placement)) return false;
      if (
        (placement === "banner" || placement === "modal") &&
        !release.settings.dismissible[placement]
      )
        return false;
      if (!target.dismissedPlacements.includes(placement)) {
        updated.dismissedAt = target.dismissedAt ?? now;
        updated.dismissedPlacements = [
          ...target.dismissedPlacements,
          placement,
        ];
      }
    } else if (command.action === "read" && !target.readAt) {
      updated.readAt = now;
    }
    if (!target.viewAt) updated.viewAt = now;
    const history = target.engagementHistory;
    const prior = history.find(
      (entry) =>
        entry.version === command.version && entry.language === language,
    );
    if (
      !prior ||
      (command.action === "read" && !prior.readAt) ||
      (command.action === "dismiss" && !prior.dismissedAt)
    ) {
      const at = now.toISOString();
      const engagement: AnnouncementEngagement = {
        version: command.version,
        language,
        viewAt: at,
        ...prior,
        ...(command.action === "read" && { readAt: prior?.readAt ?? at }),
        ...(command.action === "dismiss" && {
          dismissedAt: prior?.dismissedAt ?? at,
        }),
      };
      updated.engagementHistory = [
        ...history.filter((entry) => entry !== prior),
        engagement,
      ];
    }
    if (Object.keys(updated).length) await targets.update(key, updated);
    return true;
  });
}
