import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PostgresMcpOperations } from "@codomain/operations/composition";
import { RedisMcpAdmission } from "@codomain/usage/composition";
import { Redis } from "ioredis";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");
const database = createWorkerDatabase(process.env);
const redis = new Redis({ host: "redis", maxRetriesPerRequest: 1 });
await database.initialize();
try {
  const admission = new RedisMcpAdmission(redis);
  const actor = { accountId: randomUUID(), tokenId: randomUUID() };
  const sameOwner = { ...actor, tokenId: randomUUID() };
  const stranger = { accountId: randomUUID(), tokenId: randomUUID() };
  const requestRace = await Promise.all(
    Array.from({ length: 301 }, () => admission.request(actor)),
  );
  assert.equal(requestRace.filter(({ allowed }) => allowed).length, 300);
  assert.equal((await admission.request(actor)).allowed, false);
  const accountRace = await Promise.all(
    Array.from({ length: 301 }, () => admission.request(sameOwner)),
  );
  assert.equal(accountRace.filter(({ allowed }) => allowed).length, 300);
  assert.equal(
    (await admission.request({ ...actor, tokenId: randomUUID() })).allowed,
    false,
  );
  assert.equal((await admission.request(stranger)).allowed, true);
  const leases = await Promise.all(
    Array.from({ length: 11 }, () => admission.operation(actor.accountId)),
  );
  const active = leases.filter((lease) => "release" in lease);
  assert.equal(active.length, 10);
  assert.equal(leases.filter(({ allowed }) => !allowed).length, 1);
  await active[0]!.release();
  const next = await admission.operation(actor.accountId);
  assert.ok("release" in next);
  await next.release();
  await Promise.all(active.slice(1).map((lease) => lease.release()));

  const repository = database.getRepository("McpOperation");
  const queued = randomUUID();
  const interrupted = randomUUID();
  const started = new Date();
  await repository.insert([
    {
      ...actor,
      id: queued,
      key: randomUUID(),
      fingerprint: "a".repeat(64),
      tool: "site_create",
      status: "pending",
      progress: 0,
      cancellable: true,
      updatedAt: started,
    },
    {
      ...actor,
      id: interrupted,
      key: randomUUID(),
      fingerprint: "b".repeat(64),
      tool: "site_rename",
      status: "running",
      progress: 50,
      cancellable: false,
      updatedAt: started,
    },
  ]);
  const store = new PostgresMcpOperations(database.manager);
  assert.deepEqual(await store.read(sameOwner, queued), {
    status: "not-found",
  });
  assert.deepEqual(await store.cancel(stranger, queued, async () => true), {
    status: "not-found",
  });
  assert.deepEqual(await store.cancel(actor, queued, async () => false), {
    status: "not-found",
  });
  assert.deepEqual(await store.cancel(actor, interrupted, async () => true), {
    status: "not-cancellable",
  });
  const progress = await store.read(actor, interrupted);
  assert.equal(progress.status, "running");
  assert.ok("progress" in progress && progress.progress === 50);
  const cancellations = await Promise.all([
    store.cancel(actor, queued, async () => true),
    store.cancel(actor, queued, async () => true),
  ]);
  assert.deepEqual(
    cancellations.map(({ status }) => status),
    ["cancelled", "cancelled"],
  );
  const changed = await repository.findOneByOrFail({ id: queued });
  assert.equal(changed.status, "cancelled");
  assert.ok(changed.expiresAt instanceof Date);
  assert.equal((await store.listForOwner(actor.accountId)).length, 2);
  assert.deepEqual(await store.listForOwner(stranger.accountId), []);
  console.log(
    "PASS: layered MCP account/token and concurrent operation limits, scoped progress and concurrent cancellation",
  );
} finally {
  redis.disconnect();
  await database.destroy();
}
