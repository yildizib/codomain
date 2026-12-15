import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  admitTraffic,
  confirmTraffic,
  grantTrafficTopUp,
  readAuthorizedCustomerUsage,
} from "@codomain/usage/composition";
import { recordAdminAudit } from "@codomain/operations/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const database = createWorkerDatabase(process.env);
const peer = createWorkerDatabase(process.env);
await database.initialize();
try {
  await peer.initialize();
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const next = new Date(now);
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const nextMonth = next.toISOString().slice(0, 7);
  const accountId = randomUUID();
  const siteId = randomUUID();
  const siblingId = randomUUID();
  const policies = database.getRepository("TrafficPolicy");
  const notices = database.getRepository("TrafficNotice");
  const months = database.getRepository("TrafficMonth");
  const receipt = database.getRepository("TrafficTransfer");
  await policies.insert({
    scope: "account",
    ownerId: accountId,
    month,
    model: "hybrid",
    siteLimit: "100",
    poolLimit: "200",
  });
  const admit = (account: string, site: string, at = now) =>
    database.transaction((manager) =>
      admitTraffic(
        manager,
        { accountId: account, siteId: site, surface: "live" },
        at,
      ),
    );
  const thresholds = async (ownerId: string, period = month) =>
    (
      await notices.find({
        where: { ownerId, month: period },
        order: { threshold: "ASC" },
      })
    ).map(({ threshold, usedBytes, limitBytes }) => [
      threshold,
      usedBytes,
      limitBytes,
    ]);
  const first = await admit(accountId, siteId);
  const sibling = await admit(accountId, siblingId);
  assert.ok(first.status === "admitted" && sibling.status === "admitted");
  // Simulate a receipt that was admitted before the threshold migration.
  await receipt.update(first.transferId, {
    noticeSiteLimit: null,
    noticePoolLimit: null,
  });
  await confirmTraffic(database.manager, first.transferId, 79n);
  assert.equal(
    (await receipt.findOneByOrFail({ id: first.transferId })).noticeSiteLimit,
    "100",
  );
  assert.deepEqual(await thresholds(siteId), []);
  await Promise.all([
    confirmTraffic(database.manager, first.transferId, 80n),
    confirmTraffic(peer.manager, first.transferId, 80n),
    confirmTraffic(peer.manager, first.transferId, 79n),
  ]);
  assert.deepEqual(await thresholds(siteId), [[80, "80", "100"]]);
  await confirmTraffic(database.manager, first.transferId, 89n);
  assert.deepEqual(await thresholds(siteId), [[80, "80", "100"]]);
  await confirmTraffic(database.manager, first.transferId, 90n);
  await confirmTraffic(database.manager, first.transferId, 100n);
  assert.deepEqual(await thresholds(siteId), [
    [80, "80", "100"],
    [90, "90", "100"],
    [100, "100", "100"],
  ]);
  assert.deepEqual(await thresholds(accountId), []);

  await confirmTraffic(database.manager, sibling.transferId, 60n);
  await confirmTraffic(database.manager, sibling.transferId, 80n);
  await confirmTraffic(peer.manager, sibling.transferId, 100n);
  assert.deepEqual(await thresholds(accountId), [
    [80, "160", "200"],
    [90, "180", "200"],
    [100, "200", "200"],
  ]);
  assert.deepEqual(await thresholds(siblingId), [
    [80, "80", "100"],
    [90, "100", "100"],
    [100, "100", "100"],
  ]);
  assert.equal((await admit(accountId, siteId)).status, "exhausted");

  const query = {
    period: "day" as const,
    from: now.toISOString(),
    until: next.toISOString(),
  };
  const accountReport = await readAuthorizedCustomerUsage(
    database.manager,
    accountId,
    query,
    async () => true,
  );
  assert.equal(accountReport?.trafficNotices.length, 9);
  const siteReport = await readAuthorizedCustomerUsage(
    database.manager,
    accountId,
    { ...query, siteId },
    async () => true,
  );
  assert.deepEqual(
    new Set(siteReport?.trafficNotices.map(({ siteId: id }) => id)),
    new Set([siteId, null]),
  );
  const foreign = await readAuthorizedCustomerUsage(
    database.manager,
    randomUUID(),
    query,
    async () => true,
  );
  assert.deepEqual(foreign?.trafficNotices, []);

  await grantTrafficTopUp(
    database.manager,
    { scope: "site", ownerId: siteId },
    50n,
    now,
    "fixture",
    recordAdminAudit,
  );
  await grantTrafficTopUp(
    database.manager,
    { scope: "account", ownerId: accountId },
    100n,
    now,
    "fixture",
    recordAdminAudit,
  );
  const toppedUp = await admit(accountId, siteId);
  assert.equal(toppedUp.status, "admitted");
  assert.ok(toppedUp.status === "admitted");
  await confirmTraffic(database.manager, toppedUp.transferId, 50n);
  assert.equal(await notices.countBy({ accountId, month }), 9);

  const following = await admit(accountId, siteId, next);
  assert.ok(following.status === "admitted");
  await confirmTraffic(peer.manager, following.transferId, 80n);
  assert.deepEqual(await thresholds(siteId, nextMonth), [[80, "80", "100"]]);
  assert.equal(await notices.countBy({ accountId, month }), 9);

  const pooled = randomUUID();
  const pooledSite = randomUUID();
  await policies.insert({
    scope: "account",
    ownerId: pooled,
    month,
    model: "pool",
    siteLimit: "0",
    poolLimit: "1",
  });
  const rollback = await admit(pooled, pooledSite);
  assert.ok(rollback.status === "admitted");
  assert.deepEqual(await thresholds(pooledSite), []);
  await months.update(
    { scope: "site", ownerId: pooledSite, month },
    { confirmedBytes: "9223372036854775807" },
  );
  await assert.rejects(
    confirmTraffic(database.manager, rollback.transferId, 1n),
  );
  assert.deepEqual(await thresholds(pooled), []);
  await months.update(
    { scope: "site", ownerId: pooledSite, month },
    { confirmedBytes: "0" },
  );
  await confirmTraffic(peer.manager, rollback.transferId, 1n);
  assert.deepEqual(await thresholds(pooled), [
    [80, "1", "1"],
    [90, "1", "1"],
    [100, "1", "1"],
  ]);
  assert.deepEqual(await thresholds(pooledSite), []);
  const independent = randomUUID();
  const independentSite = randomUUID();
  await policies.insert({
    scope: "account",
    ownerId: independent,
    month,
    model: "independent",
    siteLimit: "100",
  });
  await grantTrafficTopUp(
    database.manager,
    { scope: "site", ownerId: independentSite },
    25n,
    now,
    "fixture",
    recordAdminAudit,
  );
  const elevated = await admit(independent, independentSite);
  assert.ok(elevated.status === "admitted");
  await confirmTraffic(database.manager, elevated.transferId, 99n);
  assert.deepEqual(await thresholds(independentSite), []);
  await confirmTraffic(database.manager, elevated.transferId, 100n);
  await confirmTraffic(database.manager, elevated.transferId, 112n);
  assert.deepEqual(await thresholds(independentSite), [[80, "100", "125"]]);
  await confirmTraffic(database.manager, elevated.transferId, 113n);
  await confirmTraffic(database.manager, elevated.transferId, 125n);
  assert.deepEqual(await thresholds(independentSite), [
    [80, "100", "125"],
    [90, "113", "125"],
    [100, "125", "125"],
  ]);
  assert.deepEqual(await thresholds(independent), []);
  console.log(
    "PASS: PostgreSQL emits 80/90/100 traffic notices once per site or pool and UTC month, deduplicates concurrent/retried confirmations, isolates report ownership, honors top-ups/rollover and rolls notices back atomically.",
  );
} finally {
  if (peer.isInitialized) await peer.destroy();
  await database.destroy();
}
