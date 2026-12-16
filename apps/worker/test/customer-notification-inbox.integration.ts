import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  completeQuotaMail,
  pruneNotifications,
  queueDueQuotaMail,
  readNotificationInbox,
  readQuotaMail,
  readQuotaMailHistory,
  saveMailDeliveryPolicy,
  startQuotaMailAttempt,
  recordQuotaNotification,
  saveNotificationPreference,
  saveNotificationRetention,
  updateNotificationInbox,
} from "@codomain/communications/composition";
import {
  pruneSiteActivity,
  readSiteActivity,
  recordCriticalIntent,
  recordSiteActivity,
} from "@codomain/operations/composition";
import {
  claimMcpStorageNotices,
  claimMcpTrafficNotices,
  pruneMcpTrafficNotices,
} from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";
import { deliverNextDashboardTrafficNotice } from "../src/traffic-notification-delivery.ts";
import { submitTrafficQuotaMail } from "../src/traffic-quota-mail.ts";
import { recordCommittedStorageNotices } from "../src/storage-notification-delivery.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against a disposable database.");
}
const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const accountId = randomUUID();
  const otherAccountId = randomUUID();
  const now = new Date();
  now.setUTCDate(15);
  await database.getRepository("PasswordAccount").insert(
    [accountId, otherAccountId].map((id) => ({
      id,
      email: `${id}@example.test`,
      passwordHash: null,
      language: "en",
      termsVersion: "fixture",
      privacyVersion: "fixture",
      acceptedAt: now,
      verifiedAt: now,
      sessionVersion: 0,
    })),
  );
  const entry = {
    accountId,
    sourceKey: "traffic:fixture:80",
    quota: {
      resource: "traffic",
      scope: "pool",
      siteId: null,
      threshold: 80,
      usedBytes: "800",
      limitBytes: "1000",
    },
    occurredAt: now,
  } as const;
  const manager = database.manager;
  const retries = await Promise.all([
    recordQuotaNotification(manager, entry),
    recordQuotaNotification(manager, entry),
  ]);
  assert.deepEqual(retries.sort(), [false, true]);
  assert.deepEqual(await readNotificationInbox(manager, otherAccountId, now), {
    unread: 0,
    notifications: [],
  });
  const first = await readNotificationInbox(manager, accountId, now);
  assert.equal(first.unread, 1);
  const id = first.notifications[0]?.id;
  assert.ok(id);
  assert.equal(
    await updateNotificationInbox(
      manager,
      otherAccountId,
      { action: "delete", id },
      now,
    ),
    false,
  );
  assert.equal(
    await updateNotificationInbox(
      manager,
      accountId,
      { action: "read", id },
      now,
    ),
    true,
  );
  assert.equal(
    await updateNotificationInbox(
      manager,
      accountId,
      { action: "read", id },
      now,
    ),
    false,
  );
  assert.equal(
    (await readNotificationInbox(manager, accountId, now)).unread,
    0,
  );
  assert.equal(
    await updateNotificationInbox(
      manager,
      accountId,
      { action: "delete", id },
      now,
    ),
    true,
  );
  assert.equal(await recordQuotaNotification(manager, entry), false);
  assert.deepEqual(await readNotificationInbox(manager, accountId, now), {
    unread: 0,
    notifications: [],
  });
  await recordQuotaNotification(
    manager,
    { ...entry, sourceKey: "traffic:fixture:90" },
    1,
  );
  await recordQuotaNotification(manager, {
    ...entry,
    sourceKey: "traffic:fixture:100",
  });
  assert.equal(
    await updateNotificationInbox(
      manager,
      accountId,
      { action: "read-all" },
      now,
    ),
    true,
  );
  const later = new Date(now.getTime() + 1);
  assert.equal(
    (await readNotificationInbox(manager, accountId, later)).notifications
      .length,
    1,
  );
  await pruneNotifications(manager, later);
  assert.equal(
    await database.getRepository("CustomerNotification").countBy({ accountId }),
    2,
  );
  await saveNotificationPreference(manager, accountId, {
    type: "quota-warning",
    channel: "dashboard",
    enabled: false,
  });
  await saveNotificationPreference(manager, accountId, {
    type: "quota-warning",
    channel: "email",
    enabled: false,
  });
  const month = now.toISOString().slice(0, 7);
  await database.getRepository("TrafficNotice").insert(
    [80, 90, 100].map((threshold) => ({
      accountId,
      scope: "account",
      ownerId: accountId,
      month,
      threshold,
      usedBytes: String(threshold),
      limitBytes: "100",
      occurredAt: now,
    })),
  );
  const notified: string[] = [];
  const notify = async (recipient: string) => {
    notified.push(recipient);
  };
  await Promise.all(
    Array.from({ length: 4 }, () =>
      deliverNextDashboardTrafficNotice(manager, now, notify),
    ),
  );
  assert.equal(
    await deliverNextDashboardTrafficNotice(manager, now, notify),
    false,
  );
  assert.deepEqual(notified, [accountId]);
  const delivered = await readNotificationInbox(manager, accountId, later);
  assert.equal(delivered.unread, 1);
  const unread = delivered.notifications.find(({ readAt }) => readAt === null);
  assert.ok(unread && "quota" in unread);
  assert.equal(unread.quota.threshold, 100);
  const tokenId = randomUUID();
  const intents: string[] = [];
  const recordIntent: typeof recordCriticalIntent = async (
    transaction,
    id,
    at,
  ) => {
    await recordCriticalIntent(transaction, id, at);
    intents.push(id);
  };
  const queued = await Promise.all(
    Array.from({ length: 3 }, () =>
      queueDueQuotaMail(manager, now, recordIntent),
    ),
  );
  assert.equal(queued.filter(Boolean).length, 1);
  const firstOperation = intents[0];
  assert.ok(firstOperation);
  const firstAttempt = await readQuotaMail(manager, firstOperation);
  assert.ok(firstAttempt);
  assert.equal(firstAttempt.quota.threshold, 100);
  let messageId: string | undefined;
  const transient = await submitTrafficQuotaMail(
    manager,
    firstAttempt,
    async (message, recipient) => {
      assert.equal(message.to, `${accountId}@example.test`);
      assert.match(message.subject, /100%/);
      messageId = message.messageId;
      await startQuotaMailAttempt(
        manager,
        firstAttempt,
        recipient,
        message.messageId,
        now,
      );
      return "transient";
    },
  );
  await saveMailDeliveryPolicy(manager, {
    retryMinutes: [3],
    retentionMonths: 6,
  });
  await completeQuotaMail(manager, firstAttempt, transient, now, 451);
  assert.equal(
    await queueDueQuotaMail(
      manager,
      new Date(now.getTime() + 179_999),
      recordIntent,
    ),
    false,
  );
  const retryAt = new Date(now.getTime() + 180_000);
  assert.equal(await queueDueQuotaMail(manager, retryAt, recordIntent), true);
  const secondOperation = intents[1];
  assert.ok(secondOperation);
  const secondAttempt = await readQuotaMail(manager, secondOperation);
  assert.ok(secondAttempt);
  const sent = await submitTrafficQuotaMail(
    manager,
    secondAttempt,
    async (message, recipient) => {
      assert.equal(message.messageId, messageId);
      await startQuotaMailAttempt(
        manager,
        secondAttempt,
        recipient,
        message.messageId,
        retryAt,
      );
      return "sent";
    },
  );
  await completeQuotaMail(manager, secondAttempt, sent, retryAt, 250);
  const history = (await readQuotaMailHistory(manager)).filter(
    (row) => row.mailId === firstAttempt.id,
  );
  assert.deepEqual(
    history.map(({ status, responseCode, retryCount, nextAttemptAt }) => ({
      status,
      responseCode,
      retryCount,
      nextAttemptAt,
    })),
    [
      { status: "sent", responseCode: 250, retryCount: 1, nextAttemptAt: null },
      {
        status: "retrying",
        responseCode: 451,
        retryCount: 0,
        nextAttemptAt: retryAt.toISOString(),
      },
    ],
  );
  assert.ok(
    history.every(
      (row) =>
        row.recipient === `${accountId}@example.test` &&
        row.messageId === messageId,
    ),
  );
  assert.doesNotMatch(JSON.stringify(history), /subject|text|credentials/i);
  await saveMailDeliveryPolicy(manager, {
    retryMinutes: [1, 5, 15, 30, 60],
    retentionMonths: 6,
  });
  assert.equal(await queueDueQuotaMail(manager, retryAt, recordIntent), false);
  const anotherTokenId = randomUUID();
  const otherAccountTokenId = randomUUID();
  await database.getRepository("McpCredential").insert(
    [
      { id: tokenId, accountId },
      { id: anotherTokenId, accountId },
      { id: otherAccountTokenId, accountId: otherAccountId },
    ].map((credential) => ({
      ...credential,
      name: "Fixture",
      digest: credential.id,
      state: "active",
      createdAt: now,
    })),
  );
  const claims = await Promise.all(
    Array.from({ length: 4 }, () =>
      claimMcpTrafficNotices(manager, { accountId, tokenId }, now),
    ),
  );
  assert.deepEqual(
    claims
      .flat()
      .map(({ threshold }) => threshold)
      .sort(),
    [100, 80, 90],
  );
  assert.equal(
    (
      await claimMcpTrafficNotices(
        manager,
        { accountId, tokenId: anotherTokenId },
        now,
      )
    ).length,
    3,
  );
  assert.deepEqual(
    await claimMcpTrafficNotices(
      manager,
      { accountId: otherAccountId, tokenId: otherAccountTokenId },
      now,
    ),
    [],
  );
  const nextDay = new Date(now);
  nextDay.setUTCDate(now.getUTCDate() + 1);
  await pruneMcpTrafficNotices(manager, nextDay);
  assert.equal(await database.getRepository("McpTrafficNotice").count(), 0);
  assert.equal(
    (await claimMcpTrafficNotices(manager, { accountId, tokenId }, nextDay))
      .length,
    3,
  );
  await saveNotificationPreference(manager, accountId, {
    type: "quota-warning",
    channel: "dashboard",
    enabled: true,
  });
  const scope = { accountId, siteId: randomUUID() };
  const storage = (before: number, after: number) =>
    manager.transaction((transaction) =>
      recordCommittedStorageNotices(
        transaction,
        scope,
        {
          accountUsed: before,
          siteUsed: before,
          growth: { account: after - before, site: after - before },
        },
        { accountBytes: 100, siteBytes: 100 },
        now,
      ),
    );
  await storage(79, 90);
  await storage(90, 91);
  await storage(91, 79);
  await storage(79, 80);
  assert.equal(
    await database
      .getRepository("StorageNotice")
      .countBy({ accountId, threshold: 80 }),
    4,
  );
  assert.equal(
    await database
      .getRepository("StorageNotice")
      .countBy({ accountId, threshold: 90 }),
    2,
  );
  const storageClaims = await claimMcpStorageNotices(
    manager,
    { accountId, tokenId },
    now,
  );
  assert.deepEqual(
    storageClaims.map(({ threshold }) => threshold),
    [80, 90],
  );
  assert.deepEqual(
    await claimMcpStorageNotices(manager, { accountId, tokenId }, now),
    [],
  );
  assert.equal(
    (await readNotificationInbox(manager, accountId, now)).unread,
    7,
  );
  await saveNotificationRetention(manager, 1);
  await recordQuotaNotification(manager, {
    ...entry,
    accountId: otherAccountId,
  });
  await saveNotificationRetention(manager, 90);
  assert.equal(
    (await readNotificationInbox(manager, otherAccountId, now)).unread,
    1,
  );
  assert.equal(
    (await readNotificationInbox(manager, otherAccountId, nextDay)).unread,
    0,
  );
  assert.equal(
    (await readNotificationInbox(manager, accountId, nextDay)).unread,
    7,
  );
  const activityOwner = { accountId, channel: "mcp" } as const;
  const activitySite = randomUUID();
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  await recordSiteActivity(
    manager,
    activityOwner,
    activitySite,
    cutoff,
    "site.created",
  );
  await recordSiteActivity(
    manager,
    activityOwner,
    activitySite,
    new Date(cutoff.getTime() + 1),
    "upload.infected",
  );
  const recentActivity = await readSiteActivity(manager, accountId, now);
  assert.deepEqual(
    recentActivity.map(({ siteId, action, outcome }) => ({
      siteId,
      action,
      outcome,
    })),
    [{ siteId: activitySite, action: "upload.infected", outcome: "blocked" }],
  );
  assert.deepEqual(await readSiteActivity(manager, otherAccountId, now), []);
  await pruneSiteActivity(manager, now);
  assert.equal(
    await manager.getRepository("SiteActivity").countBy({ accountId }),
    1,
  );
  assert.deepEqual(
    await readSiteActivity(manager, accountId, now),
    recentActivity,
  );
  await manager.transaction(async (transaction) => {
    await transaction.getRepository("SiteActivity").delete({ accountId });
    for (const operationId of intents) {
      await transaction
        .getRepository("CriticalDispatch")
        .delete({ operationId });
      await transaction
        .getRepository("CriticalOperation")
        .delete({ id: operationId });
    }
    await transaction.getRepository("McpCredential").delete({ accountId });
    await transaction
      .getRepository("McpCredential")
      .delete({ accountId: otherAccountId });
    await transaction.getRepository("TrafficNotice").delete({ accountId });
    await transaction
      .getRepository("PasswordAccount")
      .delete([accountId, otherAccountId]);
  });
  console.log(
    "PASS: quota delivery, daily MCP claims, saved notification expiry, and private activity retention.",
  );
} finally {
  await database.destroy();
}
