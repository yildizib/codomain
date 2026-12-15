import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  createEmptySiteDraft,
  deleteSiteDraft,
  invalidateTokenDraftLeases,
  PostgresDraftLeases,
} from "@codomain/content/composition";
import {
  lockActiveMcpCredential,
  lockVerifiedSiteOwner,
  PostgresMcpCredentials,
} from "@codomain/identity/composition";
import { recordSiteActivity } from "@codomain/operations/composition";
import { lockOwnedActiveSite } from "@codomain/sites/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const first = createWorkerDatabase(process.env);
const second = createWorkerDatabase(process.env);
await first.initialize();
try {
  await second.initialize();
  const accountId = randomUUID();
  const siteId = randomUUID();
  const start = Date.now();
  let time = start;
  const clock = () => new Date(time);
  const createdAt = clock();
  await first.getRepository("PasswordAccount").insert({
    id: accountId,
    email: `${accountId}@example.test`,
    language: "en",
    termsVersion: "fixture",
    privacyVersion: "fixture",
    acceptedAt: createdAt,
    verifiedAt: createdAt,
    sessionVersion: 0,
    loginOtpEnabled: false,
  });
  await first.getRepository("Site").insert({
    id: siteId,
    accountId,
    name: "Draft lease fixture",
    nameKey: "draft lease fixture",
    createdAt,
    state: "offline",
  });
  const draftId = await createEmptySiteDraft(first.manager, siteId, createdAt);
  const credentials = new PostgresMcpCredentials(first.manager);
  const issued = await credentials.issue(accountId, "Draft fixture", null);
  const other = await credentials.issue(accountId, "Other fixture", null);
  assert.equal(issued.status, "issued");
  assert.equal(other.status, "issued");
  const tokenId = issued.credential.id;
  const otherTokenId = other.credential.id;
  type Manager = typeof first.manager;
  const authorize = (token: string) => async (manager: Manager, id: string) =>
    (await lockActiveMcpCredential(manager, { accountId, tokenId: token })) &&
    (await lockOwnedActiveSite(manager, accountId, id));
  const actor = authorize(tokenId);
  const panel = async (manager: Manager, id: string) =>
    (await lockVerifiedSiteOwner(manager, accountId)) &&
    (await lockOwnedActiveSite(manager, accountId, id));
  const record = (manager: Manager, now: Date) =>
    recordSiteActivity(
      manager,
      { accountId, channel: "panel" },
      siteId,
      now,
      "draft.lease-force-released",
    );
  const a = new PostgresDraftLeases(first.manager, 15, clock);
  const b = new PostgresDraftLeases(second.manager, 15, clock);
  const observed = { draftId, revision: 0 };

  const contenders = await Promise.all([
    a.acquire(siteId, tokenId, observed, actor),
    b.acquire(siteId, tokenId, observed, actor),
  ]);
  assert.deepEqual(contenders.map(({ status }) => status).sort(), [
    "acquired",
    "busy",
  ]);
  const winner = contenders.find((result) => result.status === "acquired");
  assert.ok(winner);
  assert.equal(
    (
      await a.touch(
        siteId,
        otherTokenId,
        winner,
        "read",
        authorize(otherTokenId),
      )
    ).status,
    "not-found",
  );
  time += 5_000;
  assert.equal((await a.read(siteId, actor)).status, "read");
  time += 10_000;
  assert.equal(
    (await b.touch(siteId, tokenId, winner, "heartbeat", actor)).status,
    "stale",
  );
  const next = await b.acquire(siteId, tokenId, observed, actor);
  assert.equal(next.status, "acquired");
  assert.notEqual(next.workSessionId, winner.workSessionId);
  time += 14_000;
  assert.equal(
    (await a.touch(siteId, tokenId, next, "read", actor)).status,
    "read",
  );
  time += 1_000;
  assert.equal(
    (await b.acquire(siteId, tokenId, observed, actor)).status,
    "busy",
  );

  const work = { siteId, tokenId, operationId: randomUUID(), guard: next };
  const deadline = new Date(time + 30_000);
  assert.deepEqual(await a.startProcessing(work, deadline, actor), {
    status: "processing",
    deadline,
  });
  assert.deepEqual(
    await b.startProcessing(work, new Date(time + 60_000), actor),
    { status: "processing", deadline },
  );
  await assert.rejects(
    a.forceRelease(siteId, next.leaseId, "cancel", panel, async () => {
      throw new Error("audit rollback fixture");
    }),
    /audit rollback fixture/,
  );
  const stillHeld = await b.read(siteId, panel);
  assert.equal(stillHeld.status, "read");
  assert.equal(stillHeld.lease?.released, false);
  time += 15_000;
  assert.equal(
    (await b.acquire(siteId, tokenId, observed, actor)).status,
    "busy",
  );
  assert.equal(
    (await a.forceRelease(siteId, next.leaseId, "finish", panel, record))
      .status,
    "finishing",
  );
  assert.equal(
    (await b.finishProcessing({ ...work, operationId: randomUUID() }, actor))
      .status,
    "stale",
  );
  await assert.rejects(
    b.finishProcessing(work, actor, async () => {
      throw new Error("commit rollback fixture");
    }),
    /commit rollback fixture/,
  );
  const rolledBack = await a.read(siteId, panel);
  assert.equal(rolledBack.status, "read");
  assert.equal(rolledBack.revision, 0);
  assert.equal(
    (await b.finishProcessing(work, actor, async () => {})).status,
    "committed",
  );
  assert.equal(
    (await a.acquire(siteId, tokenId, observed, actor)).status,
    "stale",
  );

  const current = { draftId, revision: 1 };
  const cancellation = await a.acquire(siteId, tokenId, current, actor);
  assert.equal(cancellation.status, "acquired");
  const cancelled = { ...work, operationId: randomUUID(), guard: cancellation };
  assert.equal(
    (await a.startProcessing(cancelled, new Date(time + 3_000), actor)).status,
    "processing",
  );
  assert.equal(
    (
      await b.forceRelease(
        siteId,
        cancellation.leaseId,
        "cancel",
        panel,
        record,
      )
    ).status,
    "released",
  );
  assert.equal(
    (
      await a.finishProcessing(cancelled, actor, async () =>
        assert.fail("cancelled write"),
      )
    ).status,
    "stale",
  );

  const revocable = await b.acquire(siteId, tokenId, current, actor);
  assert.equal(revocable.status, "acquired");
  const revoked = { ...work, operationId: randomUUID(), guard: revocable };
  assert.equal(
    (await b.startProcessing(revoked, new Date(time + 20_000), actor)).status,
    "processing",
  );
  assert.equal(
    (await b.forceRelease(siteId, revocable.leaseId, "finish", panel, record))
      .status,
    "finishing",
  );
  await credentials.change(
    accountId,
    { action: "revoke", id: tokenId },
    (manager, change) => invalidateTokenDraftLeases(manager, change.tokenId),
  );
  assert.equal(
    (
      await a.finishProcessing(revoked, actor, async () =>
        assert.fail("revoked write"),
      )
    ).status,
    "not-found",
  );
  const rotation = await b.acquire(
    siteId,
    otherTokenId,
    current,
    authorize(otherTokenId),
  );
  assert.equal(rotation.status, "acquired");
  await first.transaction(async (manager) => {
    await deleteSiteDraft(manager, siteId);
    await createEmptySiteDraft(manager, siteId, clock());
  });
  assert.equal(
    (
      await b.touch(
        siteId,
        otherTokenId,
        rotation,
        "heartbeat",
        authorize(otherTokenId),
      )
    ).status,
    "not-found",
  );
  assert.equal(
    (await b.acquire(siteId, otherTokenId, current, authorize(otherTokenId)))
      .status,
    "stale",
  );
  console.log(
    "PASS: draft lease races, holder renewal, expiry, forced cancellation and completion, revoked writes, revision rollback and draft rotation",
  );
} finally {
  await Promise.allSettled([
    first.destroy(),
    ...(second.isInitialized ? [second.destroy()] : []),
  ]);
}
