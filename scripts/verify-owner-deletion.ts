import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import {
  createEmptySiteDraft,
  PrivateUploadFiles,
} from "../modules/content/dist/composition.js";
import {
  createLoginOtpCipher,
  loginOtpSecurity,
  PostgresMcpCredentials,
  PostgresLoginChallenges,
  readOwnerExportProfile,
  startDueOwnerDeletions,
} from "../modules/identity/dist/composition.js";
import {
  changeOwnerExportRestriction,
  expireOwnerExports,
  listOwnerExports,
  PostgresCriticalJobs,
  PrivateExportFiles,
  protectPendingOwnerDeletionChanges,
  readOwnerExportDownload,
  recordOwnerDeletionChange,
  requestOwnerExport,
  saveOwnerExportCooldown,
} from "../modules/operations/dist/composition.js";
import { ensureDraftLink } from "../modules/publishing/dist/composition.js";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against a disposable database.");
}

// Match application entry points: Node runs emitted JavaScript in Compose.
const [
  { applyOwnerDeletion },
  { createDraftDelivery },
  { createWorkerDatabase },
  { prepareOwnerArchive },
  { purgeOwnerAccounts },
] = await Promise.all([
  import(
    new URL("../apps/api/dist/owner-deletion.js", import.meta.url).href
  ) as Promise<typeof import("../apps/api/src/owner-deletion.ts")>,
  import(
    new URL("../apps/api/dist/draft-delivery.js", import.meta.url).href
  ) as Promise<typeof import("../apps/api/src/draft-delivery.ts")>,
  import(
    new URL("../apps/worker/dist/database.js", import.meta.url).href
  ) as Promise<typeof import("../apps/worker/src/database.ts")>,
  import(
    new URL("../apps/worker/dist/owner-export.js", import.meta.url).href
  ) as Promise<typeof import("../apps/worker/src/owner-export.ts")>,
  import(
    new URL("../apps/worker/dist/site-deletion.js", import.meta.url).href
  ) as Promise<typeof import("../apps/worker/src/site-deletion.ts")>,
]);
const database = createWorkerDatabase(process.env);
const concurrentDatabase = createWorkerDatabase(process.env);
await database.initialize();
const owner = { id: randomUUID(), sessionVersion: 0 };
const siteId = randomUUID();
const label = `privacy-${siteId.slice(0, 8)}`;
const root = await mkdtemp(join(tmpdir(), "owner-deletion-fixture-"));
try {
  await concurrentDatabase.initialize();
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
  const key = Buffer.alloc(32, 7);
  const security = { ...loginOtpSecurity(key), newCode: () => "123456" };
  let deliveryId: string | undefined;
  const challenges = new PostgresLoginChallenges(
    database,
    createLoginOtpCipher(key),
    async (_manager, id) => {
      deliveryId = id;
    },
  );
  const details = {
    accountId: owner.id,
    credentialVersion: owner.sessionVersion,
    method: "password",
    remember: false,
    device: "fixture",
    browser: "fixture",
    ip: "192.0.2.2",
    deviceKey: "",
  } as const;
  const purpose = "schedule-deletion" as const;
  const sessionDigest = "a".repeat(64);
  const challenge = await challenges.beginOwnerAction(
    details,
    { purpose, sessionDigest },
    security,
  );
  assert.ok(challenge.status === "sent" && deliveryId);
  assert.equal(
    await challenges.change(challenge.id, () => {
      throw new Error("Privacy code entered login verification.");
    }),
    undefined,
  );
  const message = await challenges.pendingCode(deliveryId, now);
  assert.equal(message?.purpose, purpose);
  assert.equal(message?.code, "123456");
  await challenges.discard(deliveryId);
  const proof = {
    id: challenge.id,
    code: "123456",
    accountId: owner.id,
    credentialVersion: owner.sessionVersion,
    purpose,
    sessionDigest,
  };
  const mustNotApply = async () => {
    throw new Error("Unbound OTP reached account deletion.");
  };
  assert.deepEqual(
    await challenges.confirmOwnerAction(
      { ...proof, purpose: "export" },
      security,
      mustNotApply,
    ),
    { status: "unavailable" },
  );
  assert.deepEqual(
    await challenges.confirmOwnerAction(
      { ...proof, sessionDigest: "b".repeat(64) },
      security,
      mustNotApply,
    ),
    { status: "unavailable" },
  );
  assert.deepEqual(
    await challenges.confirmOwnerAction(
      { ...proof, code: "999999" },
      security,
      mustNotApply,
    ),
    { status: "rejected" },
  );
  const sites = manager.getRepository("Site");
  const deletionRecords = manager.getRepository("OwnerDeletionLedger");
  const aborted = new Error(
    "Disposable transaction aborted after applying deletion.",
  );
  await assert.rejects(
    challenges.confirmOwnerAction(proof, security, async (transaction) => {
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
      await challenges.confirmOwnerAction(proof, security, (transaction) =>
        applyOwnerDeletion(transaction, owner, "schedule"),
      )
    ).status,
    "verified",
  );
  assert.deepEqual(
    await challenges.confirmOwnerAction(proof, security, mustNotApply),
    { status: "unavailable" },
  );
  assert.equal(await credentials.authenticate(issued.secret), undefined);
  const resolveDelivery = createDraftDelivery(database, "codomain.test");
  const hostname =
    (
      await manager.getRepository("HostnameClaim").findOneByOrFail({
        siteId,
      })
    ).label + ".codomain.test";
  assert.deepEqual(await resolveDelivery(hostname, "/"), {
    kind: "unavailable",
  });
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
  assert.equal(await resolveDelivery(hostname, "/"), undefined);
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
  const exportFiles = new PrivateExportFiles(join(root, "exports"));
  const files = new PrivateUploadFiles(join(root, "uploads"));
  const extraSiteId = randomUUID();
  const extraLabel = `privacy-${extraSiteId.slice(0, 8)}`;
  await database.transaction(async (transaction) => {
    await transaction.getRepository("Site").insert({
      id: extraSiteId,
      accountId: owner.id,
      name: extraLabel,
      nameKey: extraLabel,
      createdAt: now,
      state: "offline",
    });
    await transaction.getRepository("HostnameClaim").insert({
      label: extraLabel,
      siteId: extraSiteId,
    });
  });
  const requestExport = (at: Date) =>
    database.transaction(async (transaction) => {
      assert.ok(
        await readOwnerExportProfile(
          transaction,
          owner.id,
          at,
          "pessimistic_write",
        ),
      );
      return requestOwnerExport(transaction, owner.id, at);
    });
  const restrictExport = (site: string | null, restricted: boolean) =>
    concurrentDatabase.transaction(async (transaction) => {
      assert.ok(
        await readOwnerExportProfile(
          transaction,
          owner.id,
          new Date(),
          "pessimistic_write",
        ),
      );
      return changeOwnerExportRestriction(
        transaction,
        owner.id,
        site,
        restricted,
      );
    });
  await saveOwnerExportCooldown(manager, null, 18);
  await saveOwnerExportCooldown(manager, owner.id, 12);
  const exportRequest = await requestExport(now);
  assert.ok(exportRequest.status === "queued");
  const requestId = exportRequest.id;
  const prepare = () =>
    prepareOwnerArchive(
      manager,
      requestId,
      exportFiles,
      files,
      "example.test",
      async () => {},
    );
  const download = () =>
    readOwnerExportDownload(manager, owner.id, requestId, null, new Date());
  await prepare();
  const original = await download();
  assert.ok(original);
  const prepared = await manager
    .getRepository("OwnerExport")
    .findOneByOrFail({ id: requestId });
  assert.deepEqual(
    new Set(prepared.includedSiteIds),
    new Set([siteId, extraSiteId]),
  );
  assert.equal(await restrictExport(siteId, true), true);
  assert.equal(await download(), undefined);
  await expireOwnerExports(manager, new Date(), ({ accountId, archiveId }) =>
    exportFiles.discard(accountId, archiveId),
  );
  assert.equal(
    await exportFiles.openDownload(owner.id, original.archiveId),
    undefined,
  );
  await prepare();
  const narrowed = await download();
  assert.ok(narrowed && narrowed.archiveId !== original.archiveId);
  assert.deepEqual(narrowed.expiresAt, original.expiresAt);
  const narrowedRequest = await manager
    .getRepository("OwnerExport")
    .findOneByOrFail({ id: requestId });
  assert.deepEqual(narrowedRequest.includedSiteIds, [extraSiteId]);
  const fixtureJobs = new PostgresCriticalJobs(database);
  for (const { readyMailId } of [prepared, narrowedRequest]) {
    assert.equal(typeof readyMailId, "string");
    await fixtureJobs.recordDispatch(readyMailId);
    assert.equal(await fixtureJobs.claim(readyMailId, now), true);
    assert.equal(await fixtureJobs.finish(readyMailId, "succeeded"), true);
  }
  assert.deepEqual(narrowedRequest.requestedAt, now);
  assert.equal(
    (await listOwnerExports(manager, owner.id, null, new Date())).length,
    1,
  );
  assert.deepEqual(await requestExport(new Date(now.getTime() + 1)), {
    status: "cooldown",
    retryAt: new Date(now.getTime() + 12 * 3_600_000),
  });
  await saveOwnerExportCooldown(manager, owner.id, null);
  assert.deepEqual(await requestExport(new Date(now.getTime() + 1)), {
    status: "cooldown",
    retryAt: new Date(now.getTime() + 18 * 3_600_000),
  });
  await saveOwnerExportCooldown(manager, null, null);
  const removeStaleArchive = () =>
    expireOwnerExports(manager, new Date(), ({ accountId, archiveId }) =>
      exportFiles.discard(accountId, archiveId),
    );
  async function interleaveArchiveWrite(
    id: string,
    change: () => Promise<void>,
  ) {
    let writtenArchive: string | undefined;
    await prepareOwnerArchive(
      manager,
      id,
      {
        store: async (accountId, archiveId, stream) => {
          await exportFiles.store(accountId, archiveId, stream);
          writtenArchive = archiveId;
          await change();
        },
        discard: (accountId, archiveId) =>
          exportFiles.discard(accountId, archiveId),
        openDownload: (accountId, archiveId) =>
          exportFiles.openDownload(accountId, archiveId),
      },
      files,
      "example.test",
      async () =>
        assert.fail("A stale archive must not emit a ready notification."),
    );
    assert.ok(writtenArchive);
    assert.equal(
      await exportFiles.openDownload(owner.id, writtenArchive),
      undefined,
    );
    assert.equal(
      await readOwnerExportDownload(manager, owner.id, id, null, new Date()),
      undefined,
    );
  }
  // Requeue the ready archive, then restrict a site captured by its replacement.
  assert.equal(await restrictExport(siteId, false), true);
  assert.equal(await restrictExport(extraSiteId, true), true);
  await removeStaleArchive();
  await interleaveArchiveWrite(requestId, async () => {
    assert.equal(await restrictExport(siteId, true), true);
    assert.equal(await download(), undefined);
  });
  assert.equal(
    (
      await manager
        .getRepository("OwnerExport")
        .findOneByOrFail({ id: requestId })
    ).status,
    "queued",
  );
  await prepare();
  const retried = await manager
    .getRepository("OwnerExport")
    .findOneByOrFail({ id: requestId });
  assert.deepEqual(retried.includedSiteIds, []);
  assert.deepEqual(retried.expiresAt, original.expiresAt);
  await fixtureJobs.recordDispatch(retried.readyMailId);
  assert.equal(await fixtureJobs.claim(retried.readyMailId, now), true);
  assert.equal(
    await fixtureJobs.finish(retried.readyMailId, "succeeded"),
    true,
  );
  console.log(
    "PASS: a second site restriction during regeneration discards the stale ZIP and safely retries under the original deadline.",
  );
  assert.equal(await restrictExport(null, true), true);
  assert.equal(await download(), undefined);
  assert.deepEqual(await requestExport(new Date()), { status: "restricted" });
  assert.equal(await restrictExport(null, false), true);
  const pendingExport = await requestExport(
    new Date(now.getTime() + 25 * 3_600_000),
  );
  assert.ok(pendingExport.status === "queued");
  const neighborArchive = randomUUID();
  const neighborId = randomUUID();
  await exportFiles.store(
    neighborId,
    neighborArchive,
    Readable.from(["neighbor"]),
  );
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
  await interleaveArchiveWrite(pendingExport.id, async () => {
    await Promise.all([
      startDueOwnerDeletions(manager, dueAt, recordOwnerDeletionChange),
      startDueOwnerDeletions(
        concurrentDatabase.manager,
        dueAt,
        recordOwnerDeletionChange,
      ),
    ]);
  });
  console.log(
    "PASS: permanent account deletion starting during archive preparation prevents publication and removes the stale ZIP.",
  );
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
  const discard = async (id: string) => {
    await files.discardVerifiedAccount(id);
    await exportFiles.discardAccount(id);
  };
  await purgeOwnerAccounts(manager, discard);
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
    purgeOwnerAccounts(manager, async () => {
      throw storageFailure;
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
  await purgeOwnerAccounts(manager, discard);
  await purgeOwnerAccounts(manager, discard);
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
  assert.equal(
    await exportFiles.openDownload(owner.id, narrowed.archiveId),
    undefined,
  );
  const untouched = await exportFiles.openDownload(neighborId, neighborArchive);
  assert.ok(untouched);
  await untouched.handle.close();
  assert.equal(
    await manager
      .getRepository("OwnerExport")
      .existsBy({ accountId: owner.id }),
    false,
  );
  assert.equal(
    await manager
      .getRepository("OwnerExportPolicy")
      .existsBy({ accountId: owner.id }),
    false,
  );
  console.log(
    "PASS: restrictions invalidate and narrow a two-site export, preserve its deadline and allowance, and purge owner-only data.",
  );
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
  if (concurrentDatabase.isInitialized) await concurrentDatabase.destroy();
  await database.destroy();
  await rm(root, { recursive: true });
}
