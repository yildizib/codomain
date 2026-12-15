import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyOwnerDeletion } from "../apps/api/src/owner-deletion.ts";
import { createWorkerDatabase } from "../apps/worker/src/database.ts";
import { purgeOwnerAccounts } from "../apps/worker/src/owner-deletion.ts";
import {
  createEmptySiteDraft,
  PrivateUploadFiles,
} from "../modules/content/dist/composition.js";
import {
  PostgresMcpCredentials,
  startDueOwnerDeletions,
} from "../modules/identity/dist/composition.js";
import {
  protectPendingOwnerDeletionChanges,
  recordOwnerDeletionChange,
} from "../modules/operations/dist/composition.js";
import { ensureDraftLink } from "../modules/publishing/dist/composition.js";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against a disposable database.");
}

const database = createWorkerDatabase(process.env);
await database.initialize();
const owner = { id: randomUUID(), sessionVersion: 0 };
const siteId = randomUUID();
const label = `privacy-${siteId.slice(0, 8)}`;
const root = await mkdtemp(join(tmpdir(), "owner-deletion-fixture-"));
try {
  const now = new Date();
  const manager = database.manager;
  const draftId = await database.transaction(async (transaction) => {
    await transaction.getRepository("PasswordAccount").insert({
      ...owner,
      email: `${owner.id}@example.test`,
      language: "en",
      termsVersion: "fixture",
      privacyVersion: "fixture",
      acceptedAt: now,
      verifiedAt: now,
    });
    await transaction.getRepository("Site").insert({
      id: siteId,
      accountId: owner.id,
      name: label,
      nameKey: label,
      createdAt: now,
      state: "online",
    });
    await transaction.getRepository("HostnameClaim").insert({ label, siteId });
    await transaction.getRepository("PublishingSite").insert({
      siteId,
      lastVersionNumber: 1,
      versionLimit: 10,
      appliedVersionLimit: 10,
      liveVersionId: randomUUID(),
    });
    const id = await createEmptySiteDraft(transaction, siteId, now);
    await ensureDraftLink(transaction, siteId, id, 0);
    return id;
  });
  const credentials = new PostgresMcpCredentials(manager);
  const issued = await credentials.issue(owner.id, "Deletion fixture", null);
  assert.ok(issued.status === "issued");
  const sites = manager.getRepository("Site");
  const deletionRecords = manager.getRepository("OwnerDeletionLedger");
  const aborted = new Error(
    "Disposable transaction aborted after applying deletion.",
  );
  await assert.rejects(
    database.transaction(async (transaction) => {
      assert.equal(
        (await applyOwnerDeletion(transaction, owner, "schedule")).status,
        "scheduled",
      );
      throw aborted;
    }),
    (error) => error === aborted,
  );
  assert.equal((await sites.findOneByOrFail({ id: siteId })).state, "online");
  assert.ok(await credentials.authenticate(issued.secret));
  assert.equal(await deletionRecords.countBy({ accountId: owner.id }), 0);
  assert.equal(
    (
      await database.transaction((transaction) =>
        applyOwnerDeletion(transaction, owner, "schedule"),
      )
    ).status,
    "scheduled",
  );
  assert.equal(await credentials.authenticate(issued.secret), undefined);
  assert.equal(
    (
      await database.transaction((transaction) =>
        applyOwnerDeletion(transaction, owner, "cancel"),
      )
    ).status,
    "cancelled",
  );
  const offline = await sites.findOneByOrFail({ id: siteId });
  assert.equal(offline.state, "offline");
  assert.equal(offline.linkGeneration, 1);
  assert.equal(
    (await manager.getRepository("PublishingSite").findOneByOrFail({ siteId }))
      .liveVersionId,
    null,
  );
  assert.equal(
    (await manager.getRepository("DraftLink").findOneByOrFail({ draftId }))
      .activeSiteId,
    null,
  );
  assert.ok(await manager.getRepository("SiteDraft").existsBy({ id: draftId }));
  assert.ok(
    await manager.getRepository("HostnameClaim").existsBy({ label, siteId }),
  );
  assert.equal((await credentials.list(owner.id))[0]?.state, "inactive");
  assert.ok(
    await manager.getRepository("McpSecurityLedger").existsBy({
      accountId: owner.id,
      tokenId: issued.credential.id,
      state: "inactive",
    }),
  );
  const recorded = await deletionRecords.find({
    where: { accountId: owner.id },
    order: { sequence: "ASC" },
  });
  assert.deepEqual(
    recorded.map(({ state }) => state),
    ["scheduled", "cancelled"],
  );
  assert.ok(recorded[0]?.dueAt instanceof Date);
  assert.equal(recorded[1]?.dueAt, null);
  const scheduled = await database.transaction((transaction) =>
    applyOwnerDeletion(transaction, owner, "schedule"),
  );
  assert.ok(scheduled.status === "scheduled");
  const { dueAt } = scheduled;
  await startDueOwnerDeletions(
    manager,
    new Date(dueAt.getTime() - 1),
    recordOwnerDeletionChange,
  );
  assert.equal(
    await deletionRecords.countBy({ state: "permanent", accountId: owner.id }),
    0,
  );
  await Promise.all([
    startDueOwnerDeletions(manager, dueAt, recordOwnerDeletionChange),
    startDueOwnerDeletions(manager, dueAt, recordOwnerDeletionChange),
  ]);
  assert.equal(
    await deletionRecords.countBy({ state: "permanent", accountId: owner.id }),
    1,
  );
  assert.deepEqual(
    await database.transaction((transaction) =>
      applyOwnerDeletion(transaction, owner, "cancel"),
    ),
    { status: "deadline-passed" },
  );
  const uploadRoot = join(root, "uploads");
  const ledgerRoot = join(root, "ledger");
  const otherId = randomUUID();
  const hash = "a".repeat(64);
  const ownerBytes = join(uploadRoot, "verified", owner.id, hash);
  const otherBytes = join(uploadRoot, "verified", otherId, hash);
  await mkdir(ledgerRoot);
  await mkdir(join(uploadRoot, "verified", owner.id), { recursive: true });
  await mkdir(join(uploadRoot, "verified", otherId), { recursive: true });
  await writeFile(ownerBytes, "owner");
  await writeFile(otherBytes, "other");
  await manager.getRepository("VerifiedBlob").insert({
    id: randomUUID(),
    accountId: owner.id,
    sha256: hash,
    size: 5,
  });
  const files = new PrivateUploadFiles(uploadRoot);
  await purgeOwnerAccounts(manager, files);
  assert.ok(await sites.existsBy({ id: siteId }));
  assert.equal(await readFile(ownerBytes, "utf8"), "owner");
  await protectPendingOwnerDeletionChanges(
    manager,
    ledgerRoot,
    async (directory) => {
      assert.equal(directory, ledgerRoot);
    },
  );
  const storageFailure = new Error("Disposable storage unavailable.");
  await assert.rejects(
    purgeOwnerAccounts(manager, {
      discardVerifiedAccount: async () => {
        throw storageFailure;
      },
    }),
    (error) => error === storageFailure,
  );
  assert.ok(await sites.existsBy({ id: siteId }));
  assert.equal(
    (
      await deletionRecords.findOneByOrFail({
        accountId: owner.id,
        state: "permanent",
      })
    ).purgedAt,
    null,
  );
  await purgeOwnerAccounts(manager, files);
  await purgeOwnerAccounts(manager, files);
  assert.equal(
    await manager.getRepository("PasswordAccount").existsBy({ id: owner.id }),
    false,
  );
  assert.equal(await sites.existsBy({ id: siteId }), false);
  assert.equal(
    await manager.getRepository("HostnameClaim").existsBy({ label }),
    false,
  );
  assert.equal(
    await manager.getRepository("DraftLink").existsBy({ draftId }),
    false,
  );
  assert.equal(
    await manager
      .getRepository("VerifiedBlob")
      .existsBy({ accountId: owner.id }),
    false,
  );
  await assert.rejects(readFile(ownerBytes), { code: "ENOENT" });
  assert.equal(await readFile(otherBytes, "utf8"), "other");
  const purgeRecord = await deletionRecords.findOneByOrFail({
    accountId: owner.id,
    state: "permanent",
  });
  assert.ok(purgeRecord.purgedAt instanceof Date);
  const recovery = JSON.parse(
    await readFile(
      join(ledgerRoot, `owner-deletion-${purgeRecord.id}.json`),
      "utf8",
    ),
  );
  assert.equal(recovery.accountId, owner.id);
  assert.equal(recovery.state, "permanent");
  await deletionRecords.delete({ accountId: owner.id });
  await manager
    .getRepository("McpSecurityLedger")
    .delete({ accountId: owner.id });
  console.log(
    "PASS: pending deletion, cancellation, protected account purge, storage failure/retry and neighbor isolation.",
  );
} finally {
  await database.destroy();
  await rm(root, { recursive: true });
}
