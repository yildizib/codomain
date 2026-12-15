import assert from "node:assert/strict";
import { get } from "node:http";
import { setTimeout } from "node:timers/promises";
import { gunzipSync } from "node:zlib";
import {
  grantTrafficTopUp,
  readCustomerUsageReport,
  scheduleTrafficPolicy,
} from "@codomain/usage/composition";
import { recordAdminAudit } from "@codomain/operations/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const site = await database
    .getRepository("Site")
    .findOneByOrFail({ name: "MCP Atlas" });
  const { label } = await database
    .getRepository("HostnameClaim")
    .findOneByOrFail({ siteId: site.id });
  const host = `${label}.${process.env.CODOMAIN_SITE_SUFFIX ?? "codomain.test"}`;
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const months = database.getRepository("TrafficMonth");
  const transfers = database.getRepository("TrafficTransfer");
  const usage = database.getRepository("CustomerUsageHour");
  const scope = { siteId: site.id };
  const sitePeriod = { scope: "site", ownerId: site.id, month };
  const accountPeriod = { scope: "account", ownerId: site.accountId, month };
  const used = async () => ({
    site: BigInt((await months.findOneByOrFail(sitePeriod)).confirmedBytes),
    account: BigInt(
      (await months.findOneByOrFail(accountPeriod)).confirmedBytes,
    ),
  });
  const drain = async () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (!(await transfers.existsBy(scope))) return;
      await setTimeout(20);
    }
    assert.fail("Traffic confirmations did not settle.");
  };
  const liveUsage = async () => {
    const rows = await usage.findBy({
      accountId: site.accountId,
      siteId: site.id,
      surface: "live",
    });
    return rows.reduce(
      (total, row) => ({
        requests: total.requests + BigInt(row.requests),
        pageViews: total.pageViews + BigInt(row.pageViews),
        bytes: total.bytes + BigInt(row.confirmedBytes),
      }),
      { requests: 0n, pageViews: 0n, bytes: 0n },
    );
  };
  const deliver = (headers: Record<string, string> = {}, method = "GET") =>
    new Promise<{
      status: number | undefined;
      headers: import("node:http").IncomingHttpHeaders;
      body: Buffer;
    }>((resolve, reject) => {
      const request = get(
        {
          hostname: "caddy",
          port: 8080,
          path: "/",
          method,
          headers: { host, ...headers },
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("error", reject);
          response.on("end", () =>
            resolve({
              status: response.statusCode,
              headers: response.headers,
              body: Buffer.concat(chunks),
            }),
          );
        },
      );
      request.on("error", reject);
      request.setTimeout(5000, () =>
        request.destroy(new Error("Traffic fixture request timed out.")),
      );
    });

  await drain();
  const before = await used();
  const previouslyRecorded = await liveUsage();
  for (const surface of ["draft", "preview"]) {
    const rows = await usage.findBy({
      accountId: site.accountId,
      siteId: site.id,
      surface,
    });
    assert.ok(
      rows.some(
        (row) =>
          BigInt(row.requests) > 0n &&
          BigInt(row.pageViews) > 0n &&
          BigInt(row.confirmedBytes) > 0n,
      ),
      `Expected customer usage from the ${surface} journey.`,
    );
  }
  const compressed = await deliver({ "accept-encoding": "gzip" });
  assert.equal(compressed.status, 200);
  assert.equal(compressed.headers["content-encoding"], "gzip");
  assert.equal(compressed.headers["cache-control"], "no-cache");
  assert.equal(compressed.headers["x-codomain-traffic-transfer"], undefined);
  assert.match(gunzipSync(compressed.body).toString(), /Clean fixture/);
  const partial = await deliver({ range: "bytes=0-5" });
  assert.equal(partial.status, 206);
  assert.equal(partial.body.toString(), "<html>");
  const head = await deliver({}, "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  const etag = head.headers.etag;
  assert.ok(etag);
  assert.equal((await deliver({ "if-none-match": etag })).status, 304);
  const bot = await deliver({
    "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)",
  });
  assert.equal(bot.status, 200);
  const unauthenticated = await deliver({
    host: `draft-${"0".repeat(48)}.${host}`,
  });
  assert.equal(unauthenticated.status, 404);
  await drain();
  const delta = BigInt(
    compressed.body.length + partial.body.length + bot.body.length,
  );
  const after = { site: before.site + delta, account: before.account + delta };
  assert.deepEqual(await used(), after);
  assert.deepEqual(await liveUsage(), {
    requests: previouslyRecorded.requests + 5n,
    pageViews: previouslyRecorded.pageViews + 1n,
    bytes: previouslyRecorded.bytes + delta,
  });

  const previousMonth = new Date(now);
  previousMonth.setUTCDate(1);
  previousMonth.setUTCMonth(previousMonth.getUTCMonth() - 1);
  const audit = "disposable-verifier";
  assert.equal(
    await scheduleTrafficPolicy(
      database.manager,
      { scope: "site", ownerId: site.id },
      { model: null, siteLimit: after.site, poolLimit: null },
      previousMonth,
      audit,
      recordAdminAudit,
    ),
    month,
  );
  const blocked = await deliver({ "accept-language": "tr" });
  assert.equal(blocked.status, 503);
  assert.equal(blocked.headers["cache-control"], "no-store");
  assert.equal(blocked.body.toString(), "Site geçici olarak kullanılamıyor\n");
  assert.deepEqual(await used(), after);
  await grantTrafficTopUp(
    database.manager,
    { scope: "site", ownerId: site.id },
    1n,
    now,
    audit,
    recordAdminAudit,
  );
  assert.equal((await deliver({ range: "bytes=0-5" })).status, 206);
  await drain();
  assert.deepEqual(await used(), {
    site: after.site + 6n,
    account: after.account + 6n,
  });
  assert.equal((await deliver()).status, 503);
  assert.deepEqual(await liveUsage(), {
    requests: previouslyRecorded.requests + 8n,
    pageViews: previouslyRecorded.pageViews + 1n,
    bytes: previouslyRecorded.bytes + delta + 6n,
  });
  const attributedRows = await usage.findBy({ siteId: site.id });
  assert.ok(
    attributedRows.every(
      (row) =>
        row.accountId === site.accountId && row.hour.getUTCMinutes() === 0,
    ),
  );
  const scheduledReport = await readCustomerUsageReport(database.manager, {
    accountId: site.accountId,
    period: "hour",
    from: new Date(now.getTime() - 30 * 24 * 60 * 60_000),
    until: new Date(),
  });
  assert.ok(
    scheduledReport.refreshedAt,
    "The normal worker must publish an initial report.",
  );
  console.log(
    "PASS: Caddy gzip and Range match durable encoded-byte counts; HEAD, 304 and quota errors cost zero; audited top-up restores service until confirmed overage.",
  );
  console.log(
    "PASS: PostgreSQL records UTC-hour requests, completed HTML views and confirmed bytes for live, draft and preview; bots, ranges and bodyless/error responses do not add page views.",
  );
  console.log(
    "PASS: The normal Worker publishes its initial customer usage report.",
  );
} finally {
  await database.destroy();
}
