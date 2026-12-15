import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  admitTraffic,
  closeTraffic,
  confirmTraffic,
  readCustomerUsageReport,
  refreshCustomerUsage,
} from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const database = createWorkerDatabase(process.env);
const peer = createWorkerDatabase(process.env);
await database.initialize();
try {
  await peer.initialize();
  const accountId = randomUUID();
  const siteId = randomUUID();
  const otherSite = randomUUID();
  const scope = { accountId, siteId, surface: "live" as const };
  const now = new Date("2027-03-01T12:07:00Z");
  const expiredHour = new Date("2027-01-30T11:00:00Z");
  const retainedHour = new Date("2027-01-30T12:00:00Z");
  const expiredDay = new Date("2026-02-28T12:00:00Z");
  const retainedDay = new Date("2026-03-01T12:00:00Z");
  const expiredMonth = new Date("2026-03-01T00:00:00Z");
  const retainedMonth = new Date("2026-04-01T00:00:00Z");
  const hours = database.getRepository("CustomerUsageHour");
  const buckets = database.getRepository("UsageReportBucket");
  const event = (hour: Date, requests: string) => ({
    ...scope,
    hour,
    requests,
    pageViews: requests,
    confirmedBytes: requests,
  });
  await hours.insert([
    event(expiredDay, "90"),
    event(retainedDay, "1"),
    event(retainedHour, "2"),
    { ...event(new Date("2027-03-01T11:00:00Z"), "3"), siteId: otherSite },
  ]);
  await buckets.insert([
    {
      ...scope,
      scope: "site",
      ownerId: siteId,
      period: "month",
      start: expiredMonth,
      requests: "9",
      pageViews: "9",
      confirmedBytes: "9",
    },
    {
      ...scope,
      scope: "site",
      ownerId: siteId,
      period: "month",
      start: retainedMonth,
      requests: "8",
      pageViews: "8",
      confirmedBytes: "8",
    },
  ]);

  const admit = (at: Date, surface: "live" | "draft" | "preview" = "live") =>
    database.transaction((manager) =>
      admitTraffic(manager, { ...scope, surface }, at),
    );
  const active = await admit(expiredHour);
  const draft = await admit(now, "draft");
  assert.ok(active.status === "admitted" && draft.status === "admitted");
  await confirmTraffic(database.manager, active.transferId, 5n);
  await confirmTraffic(database.manager, draft.transferId, 10n);
  await closeTraffic(database.manager, draft.transferId, true);

  const read = (
    period: "hour" | "day" | "month",
    filter: { siteId?: string; surface?: "live" | "draft" } = {},
  ) =>
    readCustomerUsageReport(database.manager, {
      accountId,
      period,
      from: new Date("2026-01-01T00:00:00Z"),
      until: new Date("2027-04-01T00:00:00Z"),
      ...filter,
    });
  assert.deepEqual(await read("hour"), { refreshedAt: null, buckets: [] });
  const first = await Promise.all([
    refreshCustomerUsage(database.manager, now),
    refreshCustomerUsage(peer.manager, now),
  ]);
  assert.deepEqual(first.sort(), [false, true]);
  const draftReport = await read("hour", { siteId, surface: "draft" });
  assert.deepEqual(draftReport.refreshedAt, now);
  assert.deepEqual(
    draftReport.buckets.map(({ requests, pageViews, confirmedBytes }) => ({
      requests,
      pageViews,
      confirmedBytes,
    })),
    [{ requests: "1", pageViews: "1", confirmedBytes: "10" }],
  );
  const accountDay = await read("day", { surface: "live" });
  assert.deepEqual(
    accountDay.buckets.map(({ requests }) => requests),
    ["1", "3", "3"],
  );
  assert.equal(
    (await read("day", { siteId: otherSite, surface: "live" })).buckets[0]
      ?.requests,
    "3",
  );
  const scoped = await readCustomerUsageReport(database.manager, {
    accountId: randomUUID(),
    siteId,
    period: "hour",
    from: new Date("2027-01-01T00:00:00Z"),
    until: now,
  });
  assert.deepEqual(scoped.buckets, []);
  assert.equal(
    await buckets.existsBy({ period: "hour", start: expiredHour }),
    false,
  );
  assert.equal(
    await buckets.existsBy({ period: "hour", start: retainedHour }),
    true,
  );
  assert.equal(
    await buckets.existsBy({
      period: "day",
      start: new Date("2026-02-28T00:00:00Z"),
    }),
    false,
  );
  assert.equal(
    await buckets.existsBy({
      period: "day",
      start: new Date("2026-03-01T00:00:00Z"),
    }),
    true,
  );
  assert.equal(
    await buckets.existsBy({ period: "month", start: expiredMonth }),
    false,
  );
  assert.equal(
    await buckets.existsBy({ period: "month", start: retainedMonth }),
    true,
  );
  assert.equal(await hours.existsBy({ ...scope, hour: expiredDay }), false);
  assert.equal(await hours.existsBy({ ...scope, hour: expiredHour }), true);

  // Late confirmation still counts in the original day and month, without reviving its expired hour.
  await confirmTraffic(peer.manager, active.transferId, 9n);
  await closeTraffic(peer.manager, active.transferId, true);
  assert.equal(
    await refreshCustomerUsage(peer.manager, new Date("2027-03-01T12:14:59Z")),
    false,
  );
  const january = new Date("2027-01-01T00:00:00Z");
  const monthKey = {
    accountId,
    ownerId: siteId,
    scope: "site",
    period: "month",
    start: january,
    surface: "live",
  };
  assert.equal((await buckets.findOneByOrFail(monthKey)).confirmedBytes, "7");
  const next = new Date("2027-03-01T12:15:00Z");
  // An overflow aborts both publication and the delta acknowledgement. The same slot can retry.
  await buckets.update(monthKey, { confirmedBytes: "9223372036854775807" });
  await assert.rejects(refreshCustomerUsage(database.manager, next));
  assert.deepEqual((await read("hour")).refreshedAt, now);
  assert.equal(
    (await hours.findOneByOrFail({ ...scope, hour: expiredHour }))
      .reportPending,
    true,
  );
  await buckets.update(monthKey, { confirmedBytes: "7" });
  assert.equal(await refreshCustomerUsage(database.manager, next), true);
  assert.equal((await buckets.findOneByOrFail(monthKey)).confirmedBytes, "11");
  assert.equal(
    (
      await buckets.findOneByOrFail({
        ...monthKey,
        period: "day",
        start: new Date("2027-01-30T00:00:00Z"),
      })
    ).pageViews,
    "3",
  );
  assert.equal(await hours.existsBy({ ...scope, hour: expiredHour }), false);
  assert.equal(
    await refreshCustomerUsage(
      database.manager,
      new Date("2027-03-01T12:30:00Z"),
    ),
    true,
  );
  assert.equal((await buckets.findOneByOrFail(monthKey)).confirmedBytes, "11");
  // The shared Docker journey starts its worker after this fixture.
  await database.getRepository("UsageRefreshState").delete("customer");
  console.log(
    "PASS: PostgreSQL usage refresh publishes account/site and surface totals at UTC quarter-hour boundaries, deduplicates concurrent and retried refreshes, preserves late deltas after hourly expiry, and enforces retention.",
  );
} finally {
  if (peer.isInitialized) await peer.destroy();
  await database.destroy();
}
