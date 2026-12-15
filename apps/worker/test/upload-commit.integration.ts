import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  createEmptySiteDraft,
  invalidateTokenDraftLeases,
  PostgresDraftLeases,
  PostgresUploadAdmission,
  PostgresUploadCommit,
} from "@codomain/content/composition";
import {
  lockActiveMcpCredential,
  PostgresMcpCredentials,
} from "@codomain/identity/composition";
import { lockOwnedActiveSite } from "@codomain/sites/composition";
import { lockStorageCapacity } from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";
import { recordCommittedStorageNotices } from "../src/storage-notification-delivery.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const first = createWorkerDatabase(process.env);
const second = createWorkerDatabase(process.env);
await first.initialize();
try {
  await second.initialize();
  const accountId = randomUUID();
  const siteId = randomUUID();
  const now = new Date();
  await first.getRepository("PasswordAccount").insert({
    id: accountId,
    email: `${accountId}@example.test`,
    language: "en",
    termsVersion: "fixture",
    privacyVersion: "fixture",
    acceptedAt: now,
    verifiedAt: now,
    sessionVersion: 0,
    loginOtpEnabled: false,
  });
  await first.getRepository("Site").insert({
    id: siteId,
    accountId,
    name: siteId,
    nameKey: siteId,
    state: "offline",
    createdAt: now,
  });
  const draftId = await createEmptySiteDraft(first.manager, siteId, now);
  const credentials = new PostgresMcpCredentials(first.manager);
  const issued = await credentials.issue(
    accountId,
    "Upload commit fixture",
    null,
  );
  assert.equal(issued.status, "issued");
  const actor = { accountId, tokenId: issued.credential.id };
  const authorize = async (
    manager: typeof first.manager,
    identity: typeof actor,
    id: string,
  ) =>
    (await lockActiveMcpCredential(manager, identity)) &&
    (await lockOwnedActiveSite(manager, identity.accountId, id));
  const ports = { lockCapacity: lockStorageCapacity, authorize };
  const limits = first.getRepository("StorageLimit");
  await limits.insert({ scope: "account", ownerId: accountId, bytes: 10 });
  const leases = new PostgresDraftLeases(first.manager, 900);
  const guard = await leases.acquire(
    siteId,
    actor.tokenId,
    { draftId, revision: 0 },
    (manager, id) => authorize(manager, actor, id),
  );
  assert.equal(guard.status, "acquired");
  const admission = new PostgresUploadAdmission(first.manager, 900, ports);
  const manifest = (path: string, data: string) => ({
    path,
    size: Buffer.byteLength(data),
    sha256: createHash("sha256").update(data).digest("hex"),
  });
  const original = [
    manifest("index.html", "clean"),
    manifest("notes.txt", "notes"),
  ];
  const admitted = await admission.admit(actor, siteId, guard, original);
  assert.equal(admitted.status, "admitted");
  assert.equal(
    (await admission.start(actor, siteId, admitted.uploadId, "transfer"))
      .status,
    "processing",
  );
  let installs = 0;
  const interrupt = new PostgresUploadCommit(
    first.manager,
    900,
    ports,
    {
      async installVerified() {
        if (++installs === 2)
          throw new Error("interrupted installation fixture");
      },
    },
    recordCommittedStorageNotices,
  );
  await assert.rejects(
    interrupt.finish(actor, siteId, admitted.uploadId, "clean"),
    /interrupted installation fixture/,
  );
  const files = second.getRepository("FileReference");
  const drafts = second.getRepository("SiteDraft");
  assert.equal(await files.countBy({ snapshotId: draftId }), 0);
  assert.equal((await drafts.findOneByOrFail({ id: draftId })).revision, 0);
  const storageNotices = second.getRepository("StorageNotice");
  assert.equal(await storageNotices.countBy({ accountId }), 0);
  assert.equal(
    await second.getRepository("VerifiedBlob").countBy({ accountId }),
    0,
  );

  const commit = new PostgresUploadCommit(
    first.manager,
    900,
    ports,
    {
      async installVerified() {},
    },
    recordCommittedStorageNotices,
  );
  assert.deepEqual(
    await commit.finish(actor, siteId, admitted.uploadId, "clean"),
    { status: "committed", draftId, revision: 1 },
  );
  assert.equal(await files.countBy({ snapshotId: draftId }), 2);
  assert.equal((await drafts.findOneByOrFail({ id: draftId })).revision, 1);
  assert.deepEqual(
    (
      await storageNotices.find({
        where: { accountId },
        order: { threshold: "ASC" },
      })
    ).map(({ threshold }) => threshold),
    [80, 90, 100],
  );
  const current = { ...guard, revision: 1 };
  const replacement = [manifest("index.html", "other")];
  const neutral = await admission.admit(actor, siteId, current, replacement);
  assert.equal(neutral.status, "admitted");
  assert.equal(
    (await admission.start(actor, siteId, neutral.uploadId, "transfer")).status,
    "processing",
  );
  const cleanEntry = await files.findOneByOrFail({
    snapshotId: draftId,
    path: "index.html",
  });
  const retainedId = randomUUID();
  await second.transaction(async (manager) => {
    await lockStorageCapacity(manager, accountId, siteId);
    await manager
      .getRepository("FileReference")
      .insert({ ...cleanEntry, snapshotId: retainedId });
  });
  assert.equal(
    (await commit.finish(actor, siteId, neutral.uploadId, "clean")).status,
    "storage-limit",
  );
  assert.equal((await drafts.findOneByOrFail({ id: draftId })).revision, 1);
  assert.equal(await storageNotices.countBy({ accountId }), 3);
  assert.deepEqual(
    await files.findOneByOrFail({ snapshotId: draftId, path: "index.html" }),
    cleanEntry,
  );
  await files.delete({ snapshotId: retainedId });

  const inScan = await admission.admit(actor, siteId, current, replacement);
  assert.equal(inScan.status, "admitted");
  assert.equal(
    (await admission.start(actor, siteId, inScan.uploadId, "transfer")).status,
    "processing",
  );
  await credentials.change(
    accountId,
    { action: "revoke", id: actor.tokenId },
    (manager, event) => invalidateTokenDraftLeases(manager, event.tokenId),
  );
  assert.equal(
    (await commit.finish(actor, siteId, inScan.uploadId, "clean")).status,
    "stale",
  );
  assert.equal((await drafts.findOneByOrFail({ id: draftId })).revision, 1);
  assert.equal(
    await second.getRepository("UploadSession").countBy({ accountId }),
    0,
  );
  console.log(
    "PASS: upload commit rolls back partial installation, atomically advances all references, and rejects quota changes and revocation",
  );
} finally {
  await first.destroy();
  if (second.isInitialized) await second.destroy();
}
