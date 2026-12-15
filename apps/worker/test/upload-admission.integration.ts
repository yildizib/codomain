import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  createEmptySiteDraft,
  PostgresDraftLeases,
  PostgresUploadAdmission,
  pruneExpiredUploads,
} from "@codomain/content/composition";
import { lockVerifiedSiteOwner } from "@codomain/identity/composition";
import { lockOwnedActiveSite } from "@codomain/sites/composition";
import { lockStorageCapacity } from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const first = createWorkerDatabase(process.env);
const second = createWorkerDatabase(process.env);
await first.initialize();
try {
  await second.initialize();
  let now = new Date();
  const clock = () => now;
  const advance = (seconds: number) => {
    now = new Date(now.getTime() + seconds * 1000);
  };
  const accountId = randomUUID();
  const anotherAccount = randomUUID();
  const actor = { accountId, tokenId: randomUUID() };
  const alternate = { accountId: anotherAccount, tokenId: randomUUID() };
  const a = randomUUID();
  const b = randomUUID();
  const foreign = randomUUID();
  await first.getRepository("PasswordAccount").insert(
    [accountId, anotherAccount].map((id) => ({
      id,
      email: `${id}@example.test`,
      language: "en",
      termsVersion: "fixture",
      privacyVersion: "fixture",
      acceptedAt: now,
      verifiedAt: now,
      sessionVersion: 0,
      loginOtpEnabled: false,
    })),
  );
  await first.getRepository("Site").insert(
    [a, b, foreign].map((id) => ({
      id,
      accountId: id === foreign ? anotherAccount : accountId,
      name: id,
      nameKey: id,
      createdAt: now,
      state: "offline",
    })),
  );
  type Manager = typeof first.manager;
  const authorize = async (
    manager: Manager,
    identity: typeof actor,
    siteId: string,
  ) =>
    (await lockVerifiedSiteOwner(manager, identity.accountId)) &&
    (await lockOwnedActiveSite(manager, identity.accountId, siteId));
  const ports = { lockCapacity: lockStorageCapacity, authorize };
  const leases = new PostgresDraftLeases(first.manager, 3_600, clock);
  const acquire = async (siteId: string, identity: typeof actor) => {
    const draftId = await createEmptySiteDraft(first.manager, siteId, now);
    const guard = await leases.acquire(
      siteId,
      identity.tokenId,
      { draftId, revision: 0 },
      (manager, id) => authorize(manager, identity, id),
    );
    assert.equal(guard.status, "acquired");
    return guard;
  };
  const draftA = await acquire(a, actor);
  const draftB = await acquire(b, actor);
  const draftForeign = await acquire(foreign, alternate);
  const limits = first.getRepository("StorageLimit");
  await limits.insert({ scope: "account", ownerId: accountId, bytes: 10 });
  const left = new PostgresUploadAdmission(first.manager, 3_600, ports, clock);
  const right = new PostgresUploadAdmission(
    second.manager,
    3_600,
    ports,
    clock,
  );
  const file = { path: "index.html", size: 10, sha256: "a".repeat(64) };
  assert.equal(
    (await left.admit(actor, a, draftA, [{ ...file, path: "../index.html" }]))
      .status,
    "invalid-manifest",
  );
  const race = await Promise.all([
    left.admit(actor, a, draftA, [file]),
    right.admit(actor, b, draftB, [file]),
  ]);
  assert.deepEqual(race.map(({ status }) => status).sort(), [
    "admitted",
    "storage-limit",
  ]);
  const firstUpload = race.find((result) => result.status === "admitted");
  assert.ok(firstUpload);
  const winnerSite = race[0]?.status === "admitted" ? a : b;
  assert.equal(
    (
      await right.start(
        actor,
        winnerSite,
        firstUpload.uploadId,
        "commit-without-transfer",
      )
    ).status,
    "not-found",
  );
  advance(299);
  const processing = await right.start(
    actor,
    winnerSite,
    firstUpload.uploadId,
    "transfer",
  );
  assert.deepEqual(processing, {
    status: "processing",
    deadline: new Date(now.getTime() + 1_800_000),
  });
  advance(2);
  assert.deepEqual(
    await left.start(actor, winnerSite, firstUpload.uploadId, "transfer"),
    processing,
  );
  advance(1_798);
  assert.equal(
    (await left.start(actor, winnerSite, firstUpload.uploadId, "transfer"))
      .status,
    "stale",
  );
  await pruneExpiredUploads(first.manager, now);
  assert.equal(await first.getRepository("UploadSession").count(), 0);

  const blobs = first.getRepository("VerifiedBlob");
  const entries = first.getRepository("FileReference");
  const blobId = randomUUID();
  const trashRef = randomUUID();
  const currentRef = {
    snapshotId: draftA.draftId,
    siteId: a,
    accountId,
    path: file.path,
    blobId,
  };
  await blobs.insert({
    id: blobId,
    accountId,
    sha256: file.sha256,
    size: file.size,
  });
  await entries.insert([
    currentRef,
    { ...currentRef, snapshotId: trashRef, siteId: b },
  ]);
  const newer = { ...file, sha256: "b".repeat(64) };
  assert.deepEqual(await left.admit(actor, a, draftA, [newer]), {
    status: "storage-limit",
    scope: "account",
    limit: 10,
  });
  await entries.delete({ snapshotId: trashRef });
  const neutral = await left.admit(actor, a, draftA, [newer]);
  assert.equal(neutral.status, "admitted");
  advance(300);
  assert.equal(
    (await left.start(actor, a, neutral.uploadId, "transfer")).status,
    "stale",
  );
  await limits.insert({ scope: "site", ownerId: a, bytes: 10 });
  await limits.update({ scope: "account", ownerId: accountId }, { bytes: 100 });
  await entries.insert({ ...currentRef, snapshotId: trashRef });
  assert.deepEqual(await right.admit(actor, a, draftA, [newer]), {
    status: "storage-limit",
    scope: "site",
    limit: 10,
  });

  const abandoned = await left.admit(actor, a, draftA, [file]);
  assert.equal(abandoned.status, "admitted");
  advance(300);
  assert.equal(
    (await left.start(actor, a, abandoned.uploadId, "commit-without-transfer"))
      .status,
    "stale",
  );
  await pruneExpiredUploads(first.manager, now);
  assert.equal(await first.getRepository("UploadBlobPin").count(), 0);
  const ready = await left.admit(actor, a, draftA, [file]);
  assert.equal(ready.status, "admitted");
  assert.deepEqual(ready.missing, []);
  assert.equal(
    await first
      .getRepository("UploadBlobPin")
      .countBy({ uploadId: ready.uploadId }),
    1,
  );
  const isolated = await right.admit(alternate, foreign, draftForeign, [file]);
  assert.equal(isolated.status, "admitted");
  assert.deepEqual(isolated.missing, [file]);
  assert.equal(
    await first
      .getRepository("UploadBlobPin")
      .countBy({ uploadId: isolated.uploadId }),
    0,
  );
  assert.equal(
    (await right.start(alternate, a, ready.uploadId, "commit-without-transfer"))
      .status,
    "not-found",
  );
  advance(299);
  const commit = await right.start(
    actor,
    a,
    ready.uploadId,
    "commit-without-transfer",
  );
  assert.deepEqual(commit, {
    status: "processing",
    deadline: new Date(now.getTime() + 1_800_000),
  });
  advance(1);
  assert.deepEqual(
    await left.start(actor, a, ready.uploadId, "commit-without-transfer"),
    commit,
  );
  assert.equal(
    (await left.start(alternate, foreign, isolated.uploadId, "transfer"))
      .status,
    "stale",
  );
  await pruneExpiredUploads(first.manager, now);
  assert.equal(await first.getRepository("UploadSession").count(), 1);
  assert.equal(await first.getRepository("UploadBlobPin").count(), 1);
  assert.equal(await entries.countBy({ accountId }), 2);
  assert.equal(
    (
      await first
        .getRepository("SiteDraft")
        .findOneByOrFail({ id: draftA.draftId })
    ).revision,
    0,
  );
  console.log(
    "PASS: upload preflight aggregates errors, reserves the last bytes once, respects retained references and account isolation, pins verified hashes and preserves both processing clocks",
  );
} finally {
  await first.destroy();
  if (second.isInitialized) await second.destroy();
}
