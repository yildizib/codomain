import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  completeQuotaMail,
  pruneNotifications,
  queueDueQuotaMail,
  readNotificationInbox,
  readQuotaMail,
  recordQuotaNotification,
  saveNotificationPreference,
  updateNotificationInbox,
} from "@codomain/communications/composition";
import { recordCriticalIntent } from "@codomain/operations/composition";
import {
  claimMcpTrafficNotices,
  pruneMcpTrafficNotices,
} from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";
import { deliverNextDashboardTrafficNotice } from "../src/traffic-notification-delivery.ts";
import { submitTrafficQuotaMail } from "../src/traffic-quota-mail.ts";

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
  assert.equal(
    delivered.notifications.find(({ readAt }) => readAt === null)?.quota
      .threshold,
    100,
  );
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
    async (message) => {
      assert.equal(message.to, `${accountId}@example.test`);
      assert.match(message.subject, /100%/);
      messageId = message.messageId;
      return "transient";
    },
  );
  await completeQuotaMail(manager, firstAttempt, transient, now);
  assert.equal(
    await queueDueQuotaMail(
      manager,
      new Date(now.getTime() + 59_999),
      recordIntent,
    ),
    false,
  );
  const retryAt = new Date(now.getTime() + 60_000);
  assert.equal(await queueDueQuotaMail(manager, retryAt, recordIntent), true);
  const secondOperation = intents[1];
  assert.ok(secondOperation);
  const secondAttempt = await readQuotaMail(manager, secondOperation);
  assert.ok(secondAttempt);
  const sent = await submitTrafficQuotaMail(
    manager,
    secondAttempt,
    async (message) => {
      assert.equal(message.messageId, messageId);
      return "sent";
    },
  );
  await completeQuotaMail(manager, secondAttempt, sent, retryAt);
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
  await manager.transaction(async (transaction) => {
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
    "PASS: notification inbox, mandatory Dashboard and email delivery, email retry, and daily MCP claims per credential.",
  );
} finally {
  await database.destroy();
}
