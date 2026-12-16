import type {
  AnnouncementAudience,
  AnnouncementAudiencePreview,
} from "@codomain/contracts/announcements";
import type { EntityManager } from "typeorm";
import { readNotificationPreference } from "./customer-notification-preferences.js";

function inCountRange(count: number, range?: { min: number; max: number }) {
  return !range || (count >= range.min && count <= range.max);
}

function meetsPercent(used: bigint, limit: bigint, minimum: number) {
  return limit > 0n && used * 100n >= limit * BigInt(minimum);
}

type AnnouncementCandidate = Pick<
  AnnouncementAudiencePreview["sample"][number],
  "accountId" | "email" | "language" | "status"
>;
export interface AnnouncementAudienceReaders {
  listAnnouncementCandidates(
    manager: EntityManager,
    filter: AnnouncementAudience,
    now: Date,
    after?: string,
  ): Promise<AnnouncementCandidate[]>;
  lastAnnouncementSignIn(
    manager: EntityManager,
    accountId: string,
  ): Promise<Date | undefined>;
  hasMcpSiteActivity(
    manager: EntityManager,
    accountId: string,
    since: Date,
    now: Date,
  ): Promise<boolean>;
  readAnnouncementSiteCounts(
    manager: EntityManager,
    accountId: string,
    now: Date,
  ): Promise<{ siteIds: string[]; active: number }>;
  readRetainedStorageUsage(
    manager: EntityManager,
    accountId: string,
    siteId: string | null,
  ): Promise<number>;
  readStorageLimits(
    manager: EntityManager,
    accountId: string,
    siteId: string | null,
  ): Promise<{ accountBytes: number }>;
  currentTrafficQuota(
    manager: EntityManager,
    accountId: string,
    siteId: string | null,
    now: Date,
  ): Promise<{ usedBytes: string; limitBytes: string } | undefined>;
}

async function matchesTraffic(
  manager: EntityManager,
  readers: AnnouncementAudienceReaders,
  accountId: string,
  siteIds: string[],
  minimum: number,
  now: Date,
) {
  for (const siteId of [null, ...siteIds]) {
    const quota = await readers.currentTrafficQuota(
      manager,
      accountId,
      siteId,
      now,
    );
    if (
      quota &&
      meetsPercent(BigInt(quota.usedBytes), BigInt(quota.limitBytes), minimum)
    )
      return true;
  }
  return false;
}

async function matchesActivity(
  manager: EntityManager,
  readers: AnnouncementAudienceReaders,
  accountId: string,
  filter: AnnouncementAudience,
  now: Date,
) {
  if (filter.lastSignIn) {
    const last = await readers.lastAnnouncementSignIn(manager, accountId);
    if (
      !last ||
      last < new Date(filter.lastSignIn.from) ||
      last > new Date(filter.lastSignIn.through)
    )
      return false;
  }
  if (
    filter.usedMcpSince &&
    !(await readers.hasMcpSiteActivity(
      manager,
      accountId,
      new Date(filter.usedMcpSince),
      now,
    ))
  ) {
    return false;
  }
  if (filter.minimumStoragePercent !== undefined) {
    const [used, limit] = await Promise.all([
      readers.readRetainedStorageUsage(manager, accountId, null),
      readers.readStorageLimits(manager, accountId, null),
    ]);
    if (
      !meetsPercent(
        BigInt(used),
        BigInt(limit.accountBytes),
        filter.minimumStoragePercent,
      )
    )
      return false;
  }
  if (
    filter.sites ||
    filter.activeSites ||
    filter.minimumTrafficPercent !== undefined
  ) {
    const { siteIds, active } = await readers.readAnnouncementSiteCounts(
      manager,
      accountId,
      now,
    );
    if (
      !inCountRange(siteIds.length, filter.sites) ||
      !inCountRange(active, filter.activeSites)
    )
      return false;
    if (
      filter.minimumTrafficPercent !== undefined &&
      !(await matchesTraffic(
        manager,
        readers,
        accountId,
        siteIds,
        filter.minimumTrafficPercent,
        now,
      ))
    )
      return false;
  }
  return true;
}

export async function* announcementCandidates(
  manager: EntityManager,
  readers: AnnouncementAudienceReaders,
  filter: AnnouncementAudience,
  now: Date,
): AsyncGenerator<AnnouncementCandidate> {
  let after: string | undefined;
  for (;;) {
    const candidates = await readers.listAnnouncementCandidates(
      manager,
      filter,
      now,
      after,
    );
    const last = candidates.at(-1);
    if (!last) return;
    for (const candidate of candidates) {
      const { accountId, status } = candidate;
      if (filter.statuses && !filter.statuses.includes(status)) continue;
      if (!(await matchesActivity(manager, readers, accountId, filter, now)))
        continue;
      yield candidate;
    }
    if (candidates.length < 100) return;
    after = last.accountId;
  }
}

export async function previewAnnouncementAudience(
  manager: EntityManager,
  readers: AnnouncementAudienceReaders,
  filter: AnnouncementAudience,
  now = new Date(),
) {
  const sample: AnnouncementAudiencePreview["sample"] = [];
  let matched = 0;
  let dashboard = 0;
  let email = 0;
  for await (const candidate of announcementCandidates(
    manager,
    readers,
    filter,
    now,
  )) {
    const { accountId } = candidate;
    const [dashboardPreference, emailPreference] = await Promise.all([
      readNotificationPreference(
        manager,
        accountId,
        "announcement",
        "dashboard",
      ),
      readNotificationPreference(manager, accountId, "announcement", "email"),
    ]);
    const recipient = {
      ...candidate,
      dashboardEnabled: dashboardPreference.enabled,
      emailEnabled: emailPreference.enabled,
    };
    matched++;
    if (recipient.dashboardEnabled) dashboard++;
    if (recipient.emailEnabled) email++;
    if (sample.length < 50) sample.push(recipient);
  }
  return { matched, dashboard, email, sample };
}
