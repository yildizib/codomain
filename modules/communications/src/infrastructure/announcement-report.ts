import type { AnnouncementReport } from "@codomain/contracts/announcements";
import type { EntityManager } from "typeorm";
import {
  announcementRecipientPages,
  currentAnnouncementEmail,
} from "./announcement-management.js";
import {
  announcementRelease,
  type AnnouncementEmailResult,
  type AnnouncementRecipientRow,
} from "./announcement-schedule.js";

function counts() {
  return {
    views: 0,
    reads: 0,
    dismissals: 0,
    emailSent: 0,
    emailFailed: 0,
    emailPending: 0,
    emailSkipped: 0,
  };
}
const emailMetric = {
  sent: "emailSent",
  failed: "emailFailed",
  queued: "emailPending",
  skipped: "emailSkipped",
} as const;

function emailResults(row: AnnouncementRecipientRow, defaultVersion: number) {
  const current = currentAnnouncementEmail(row, defaultVersion);
  return current ? [...row.emailHistory, current] : row.emailHistory;
}

function engagementResults(
  row: AnnouncementRecipientRow,
  defaultVersion: number,
) {
  if (row.engagementHistory.length || !row.viewAt || !row.language)
    return row.engagementHistory;
  return [
    {
      version: defaultVersion,
      language: row.language,
      viewAt: row.viewAt.toISOString(),
      readAt: row.readAt?.toISOString(),
      dismissedAt: row.dismissedAt?.toISOString(),
    },
  ];
}

export async function readAnnouncementReport(
  manager: EntityManager,
  id: string,
): Promise<AnnouncementReport | undefined> {
  const release = await manager
    .getRepository(announcementRelease)
    .findOneBy({ id });
  if (!release) return undefined;
  const totals = { ...counts(), targets: 0, dashboardDelivered: 0 };
  const breakdown = new Map<string, AnnouncementReport["breakdown"][number]>();
  function group({
    version,
    language,
  }: Pick<AnnouncementEmailResult, "version" | "language">) {
    const key = `${version}:${language}`;
    const entry = breakdown.get(key) ?? { version, language, ...counts() };
    breakdown.set(key, entry);
    return entry;
  }
  for await (const rows of announcementRecipientPages(manager, id)) {
    for (const row of rows) {
      const engagement = engagementResults(row, release.version);
      totals.targets++;
      if (row.dashboardAt) totals.dashboardDelivered++;
      if (engagement.length) totals.views++;
      if (engagement.some((entry) => entry.readAt)) totals.reads++;
      if (engagement.some((entry) => entry.dismissedAt)) totals.dismissals++;
      for (const entry of engagement) {
        const bucket = group(entry);
        bucket.views++;
        if (entry.readAt) bucket.reads++;
        if (entry.dismissedAt) bucket.dismissals++;
      }
      for (const email of emailResults(row, release.version)) {
        const field = emailMetric[email.status];
        totals[field]++;
        group(email)[field]++;
      }
    }
  }
  return {
    ...totals,
    dashboardVersion: release.dashboardVersion,
    emailEnabled: release.settings.channels.includes("email"),
    endsAt: release.endsAt.toISOString(),
    readRate: totals.dashboardDelivered
      ? totals.reads / totals.dashboardDelivered
      : 0,
    breakdown: [...breakdown.values()].sort(
      (a, b) => a.version - b.version || a.language.localeCompare(b.language),
    ),
  };
}

export async function openAnnouncementCsv(manager: EntityManager, id: string) {
  const release = await manager
    .getRepository(announcementRelease)
    .findOneBy({ id });
  if (!release) return undefined;
  async function* rows(version: number) {
    yield "account_id,channel,version,language,status,viewed_at,read_at,dismissed_at\r\n";
    for await (const recipients of announcementRecipientPages(manager, id)) {
      for (const row of recipients) {
        const engagement = engagementResults(row, version);
        if (row.dashboardAt && !engagement.length) {
          yield `${row.accountId},dashboard,,${row.language ?? ""},available,,,\r\n`;
        }
        for (const entry of engagement) {
          yield `${row.accountId},dashboard,${entry.version},${entry.language},available,${entry.viewAt},${entry.readAt ?? ""},${entry.dismissedAt ?? ""}\r\n`;
        }
        for (const entry of emailResults(row, version)) {
          yield `${row.accountId},email,${entry.version},${entry.language},${entry.status},,,\r\n`;
        }
        if (!row.dashboardAt && !row.emailStatus && !row.emailHistory.length) {
          yield `${row.accountId},,,${row.language ?? ""},not-delivered,,,\r\n`;
        }
      }
    }
  }
  return rows(release.version);
}
