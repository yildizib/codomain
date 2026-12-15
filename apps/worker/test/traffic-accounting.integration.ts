import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { admitTraffic, confirmTraffic } from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const database = createWorkerDatabase(process.env);
const peer = createWorkerDatabase(process.env);
await database.initialize();
try {
  await peer.initialize();
  const january = new Date("2027-01-31T23:59:59.999Z");
  const february = new Date("2027-02-01T00:00:00.000Z");
  const accountId = randomUUID();
  const siteId = randomUUID();
  const siblingId = randomUUID();
  const policies = database.getRepository("TrafficPolicy");
  const months = database.getRepository("TrafficMonth");
  const usage = database.getRepository("CustomerUsageHour");
  await policies.insert([
    {
      scope: "account",
      ownerId: accountId,
      month: "2027-01",
      model: "hybrid",
      siteLimit: "7",
      poolLimit: "12",
    },
    {
      scope: "account",
      ownerId: accountId,
      month: "2027-02",
      model: "pool",
      siteLimit: "1",
      poolLimit: "16",
    },
    { scope: "site", ownerId: siteId, month: "2027-01", siteLimit: "5" },
  ]);
  const admit = (
    site: string,
    now: Date,
    surface: "live" | "draft" | "preview" = "live",
  ) =>
    database.transaction((manager) =>
      admitTraffic(manager, { accountId, siteId: site, surface }, now),
    );
  const total = async (
    scope: "account" | "site",
    ownerId: string,
    month = "2027-01",
  ) =>
    (await months.findOneByOrFail({ scope, ownerId, month }))
      .confirmedBytes as string;

  const draft = await admit(siteId, january, "draft");
  const preview = await admit(siteId, january, "preview");
  assert.ok(draft.status === "admitted" && preview.status === "admitted");
  assert.equal(await total("account", accountId), "0");
  await Promise.all([
    confirmTraffic(database.manager, draft.transferId, 5n),
    confirmTraffic(peer.manager, draft.transferId, 5n),
    confirmTraffic(peer.manager, draft.transferId, 4n),
  ]);
  const januaryDraft = {
    accountId,
    siteId,
    surface: "draft",
    hour: new Date("2027-01-31T23:00:00.000Z"),
  };
  assert.deepEqual(await usage.findOneByOrFail(januaryDraft), {
    ...januaryDraft,
    requests: "1",
    pageViews: "0",
    confirmedBytes: "5",
    published: null,
    reportPending: true,
  });
  assert.equal(await total("site", siteId), "5");
  assert.equal(await total("account", accountId), "5");
  assert.deepEqual(await admit(siteId, january), { status: "exhausted" });
  assert.equal(
    await confirmTraffic(peer.manager, preview.transferId, 8n),
    true,
  );
  assert.equal(await total("site", siteId), "13");
  assert.equal(await total("account", accountId), "13");
  assert.deepEqual(await admit(siblingId, january), { status: "exhausted" });

  await months.update(
    { scope: "account", ownerId: accountId, month: "2027-01" },
    { topUpBytes: "2" },
  );
  const sibling = await admit(siblingId, january);
  assert.equal(sibling.status, "admitted");
  assert.deepEqual(await admit(siteId, january), { status: "exhausted" });
  await months.update(
    { scope: "site", ownerId: siteId, month: "2027-01" },
    { topUpBytes: "9" },
  );
  assert.equal((await admit(siteId, january)).status, "admitted");

  const newMonth = await admit(siteId, february);
  assert.equal(newMonth.status, "admitted");
  assert.equal(await total("account", accountId, "2027-02"), "0");
  await confirmTraffic(database.manager, draft.transferId, 6n);
  assert.equal((await usage.findOneByOrFail(januaryDraft)).confirmedBytes, "6");
  assert.equal(await total("account", accountId), "14");
  assert.equal(await total("account", accountId, "2027-02"), "0");
  assert.deepEqual(await admit(siblingId, january), { status: "exhausted" });
  assert.ok(newMonth.status === "admitted");
  await confirmTraffic(database.manager, newMonth.transferId, 5n);
  assert.equal((await admit(siteId, february)).status, "admitted");
  assert.equal(await confirmTraffic(database.manager, randomUUID(), 1n), false);

  await months.update(
    { scope: "site", ownerId: siteId, month: "2027-02" },
    { confirmedBytes: "9223372036854775807" },
  );
  await assert.rejects(
    confirmTraffic(database.manager, newMonth.transferId, 6n),
  );
  assert.equal(await total("account", accountId, "2027-02"), "5");
  assert.equal(
    (
      await database
        .getRepository("TrafficTransfer")
        .findOneByOrFail({ id: newMonth.transferId })
    ).confirmedBytes,
    "5",
  );
  console.log(
    "PASS: PostgreSQL counts only confirmations, deduplicates concurrent reports, protects both counters on rollback, and preserves overage, hybrid top-ups and UTC admission periods",
  );
} finally {
  if (peer.isInitialized) await peer.destroy();
  await database.destroy();
}
