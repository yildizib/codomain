import type {
  AnnouncementAudience,
  AnnouncementAudiencePreview,
} from "@codomain/contracts/announcements";
import { readRetainedStorageUsage } from "@codomain/content/composition";
import {
  lastAnnouncementSignIn,
  listAnnouncementCandidates,
} from "@codomain/identity/composition";
import { hasMcpSiteActivity } from "@codomain/operations/composition";
import { readAnnouncementSiteCounts } from "@codomain/sites/composition";
import {
  currentTrafficQuota,
  readStorageLimits,
} from "@codomain/usage/composition";
import type { EntityManager } from "typeorm";
import { readNotificationPreference } from "./customer-notification-preferences.js";

function inCountRange(count: number, range?: { min: number; max: number }) {
  return !range || (count >= range.min && count <= range.max);
}

function meetsPercent(used: bigint, limit: bigint, minimum: number) {
  return limit > 0n && used * 100n >= limit * BigInt(minimum);
}

async function matchesTraffic(
  manager: EntityManager,
  accountId: string,
  siteIds: string[],
  minimum: number,
  now: Date,
) {
  for (const siteId of [null, ...siteIds]) {
    const quota = await currentTrafficQuota(manager, accountId, siteId, now);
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
  accountId: string,
  filter: AnnouncementAudience,
  now: Date,
) {
  if (filter.lastSignIn) {
    const last = await lastAnnouncementSignIn(manager, accountId);
    if (
      !last ||
      last < new Date(filter.lastSignIn.from) ||
      last > new Date(filter.lastSignIn.through)
    )
      return false;
  }
  if (
    filter.usedMcpSince &&
    !(await hasMcpSiteActivity(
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
      readRetainedStorageUsage(manager, accountId, null),
      readStorageLimits(manager, accountId, null),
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
    const { siteIds, active } = await readAnnouncementSiteCounts(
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

async function* announcementRecipients(
  manager: EntityManager,
  filter: AnnouncementAudience,
  now: Date,
) {
  let after: string | undefined;
  for (;;) {
    const candidates = await listAnnouncementCandidates(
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
      if (!(await matchesActivity(manager, accountId, filter, now))) continue;
      const [dashboard, email] = await Promise.all([
        readNotificationPreference(
          manager,
          accountId,
          "announcement",
          "dashboard",
        ),
        readNotificationPreference(manager, accountId, "announcement", "email"),
      ]);
      yield {
        ...candidate,
        dashboardEnabled: dashboard.enabled,
        emailEnabled: email.enabled,
      };
    }
    if (candidates.length < 100) return;
    after = last.accountId;
  }
}

export async function previewAnnouncementAudience(
  manager: EntityManager,
  filter: AnnouncementAudience,
  now = new Date(),
) {
  const sample: AnnouncementAudiencePreview["sample"] = [];
  let matched = 0;
  let dashboard = 0;
  let email = 0;
  for await (const recipient of announcementRecipients(manager, filter, now)) {
    matched++;
    if (recipient.dashboardEnabled) dashboard++;
    if (recipient.emailEnabled) email++;
    if (sample.length < 50) sample.push(recipient);
  }
  return { matched, dashboard, email, sample };
}
