import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { chown, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Redis } from "ioredis";
import {
  serializeScopedRestoreAction,
  type ScopedRestoreAction,
} from "@codomain/contracts/admin";
import { PrivateUploadFiles } from "@codomain/content/composition";
import {
  adminSessionDigest,
  RedisAdminSessions,
} from "@codomain/identity/composition";
import { authorizeScopedRestore } from "@codomain/operations/composition";
import { runScopedRestoreWorker } from "./scoped-restore-worker-fixture.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only with disposable restore projects.");
const { createWorkerDatabase } = (await import(
  new URL("../dist/database.js", import.meta.url).href
)) as typeof import("../src/database.js");
const { previewScopedRestore } = (await import(
  new URL("../dist/scoped-restore-preview.js", import.meta.url).href
)) as typeof import("../src/scoped-restore-preview.js");
const { applyScopedAccount } = (await import(
  new URL("../dist/apply-scoped-account.js", import.meta.url).href
)) as typeof import("../src/apply-scoped-account.js");
const { createUploadWorker } = (await import(
  new URL("../dist/upload-worker.js", import.meta.url).href
)) as typeof import("../src/upload-worker.js");

const [state, accountId, siteId, versionId] = process.argv.slice(2);
assert.ok(state && accountId && siteId && versionId);
const receipt = JSON.parse(
  await readFile(join(state, "load-complete"), "utf8"),
);
const evidence = {
  point: receipt.point,
  manifestSha256: receipt.manifestSha256,
  ledgerSha256: receipt.ledgerSha256,
};
const current = createWorkerDatabase(process.env);
const archived = createWorkerDatabase({
  CODOMAIN_DB_HOST: process.env.CODOMAIN_SCOPED_RESTORE_SOURCE_HOST,
  CODOMAIN_DB_PASSWORD: process.env.CODOMAIN_SCOPED_RESTORE_SOURCE_PASSWORD,
});
const redis = new Redis({
  host: process.env.CODOMAIN_REDIS_HOST,
  maxRetriesPerRequest: 1,
});
const sessions = new RedisAdminSessions(redis);
const currentRoot = "/current-content/uploads";
const archivedRoot = "/archived-content/uploads";
const backupDirectory = "/fixture-backups";
const target = { scope: "account", accountId } as const;
// The application Worker keeps sweeping uploads while a restore runs.
let sweeps = 0;
const sweepUploads = async () => {
  const worker = createUploadWorker(
    current,
    { ...process.env, CODOMAIN_UPLOAD_DIRECTORY: currentRoot },
    "unused",
    { publish: async () => 0, disconnect: () => {} },
  );
  try {
    await worker.sweep();
    sweeps++;
  } finally {
    worker.close();
  }
};
class SweptUploadFiles extends PrivateUploadFiles {
  override async stage(...input: Parameters<PrivateUploadFiles["stage"]>) {
    const staged = await super.stage(...input);
    await sweepUploads();
    return staged;
  }
}
await current.initialize();
try {
  await archived.initialize();
  const accounts = current.getRepository("PasswordAccount");
  const preferences = current.getRepository("CustomerNotificationPreference");
  const credentials = current.getRepository("McpCredential");
  const sites = current.getRepository("Site");
  const claims = current.getRepository("HostnameClaim");
  const drafts = current.getRepository("SiteDraft");
  const links = current.getRepository("DraftLink");
  const versions = current.getRepository("SiteVersion");
  const publishing = current.getRepository("PublishingSite");
  const files = current.getRepository("FileReference");
  const blobs = current.getRepository("VerifiedBlob");
  const capacity = current.getRepository("SiteCapacity");
  const changes = current.getRepository("SiteAddressChange");
  const deletions = current.getRepository("OwnerDeletionLedger");
  const authorization = current.getRepository("ScopedRestoreAuthorization");
  const audits = current.getRepository("AdminAudit");

  const adminId = randomUUID();
  await current.getRepository("AdminAccount").insert({
    id: adminId,
    email: `${adminId}@example.test`,
    passwordHash: "fixture",
    language: "en",
    verifiedAt: new Date(),
  });
  const token = await sessions.issue({ adminId, version: 0 });
  const actor = {
    adminId,
    version: 0,
    token,
    sessionDigest: adminSessionDigest(token),
  };
  const authorize = async () => {
    const { previewSha256 } = await previewScopedRestore(
      current.manager,
      archived.manager,
      target,
      evidence,
      new Date(),
    );
    const command: ScopedRestoreAction = {
      kind: "scoped-restore",
      target,
      reason: "Recover the reviewed account fixture",
      backupManifestSha256: evidence.manifestSha256,
      previewSha256,
    };
    const { id } = await current.transaction((manager) =>
      authorizeScopedRestore(
        manager,
        actor,
        serializeScopedRestoreAction(command),
        new Date(),
        Date.now() + 300_000,
      ),
    );
    return {
      current,
      archived,
      actor,
      authorizationId: id,
      requestId: randomUUID(),
      command,
      evidence,
      currentFiles: new SweptUploadFiles(currentRoot, "restore-staging"),
      archivedFiles: new PrivateUploadFiles(archivedRoot),
      backupDirectory,
      verifyBoundary: async () => {},
    };
  };

  // Everything the replacement may touch, for exact before and after comparison.
  const snapshot = async (id: string) => {
    const owned = await sites.find({
      where: { accountId: id },
      order: { id: "ASC" },
    });
    const siteIds = owned.map((site) => site.id);
    // An empty filter would match every site.
    assert.ok(siteIds.length);
    const inSites = siteIds.map((siteId) => ({ siteId }));
    return {
      account: await accounts.findOneBy({ id }),
      preferences: await preferences.findBy({ accountId: id }),
      credentials: await credentials.findBy({ accountId: id }),
      capacity: await capacity.findOneBy({ accountId: id }),
      sites: owned,
      claims: await claims.find({
        where: [
          ...inSites,
          ...siteIds.map((formerSiteId) => ({ formerSiteId })),
        ],
        order: { label: "ASC" },
      }),
      drafts: await drafts.find({ where: inSites, order: { id: "ASC" } }),
      links: await links.findBy(
        siteIds.map((activeSiteId) => ({ activeSiteId })),
      ),
      versions: await versions.find({ where: inSites, order: { id: "ASC" } }),
      publishing: await publishing.find({
        where: inSites,
        order: { siteId: "ASC" },
      }),
      files: await files.find({
        where: { accountId: id },
        order: { snapshotId: "ASC", path: "ASC" },
      }),
      blobs: await blobs.find({
        where: { accountId: id },
        order: { id: "ASC" },
      }),
      changes: await changes.countBy(inSites),
    };
  };
  const addSite = async (owner: string, name: string) => {
    const id = randomUUID();
    const draftId = randomUUID();
    await sites.insert({
      id,
      accountId: owner,
      name,
      nameKey: name.toLowerCase(),
      state: "online",
      createdAt: new Date(),
    });
    await claims.insert({ label: name.toLowerCase(), siteId: id });
    await drafts.insert({
      id: draftId,
      siteId: id,
      revision: 3,
      createdAt: new Date(),
      settings: {},
    });
    await links.insert({
      token: createHash("sha256").update(id).digest("hex").slice(0, 48),
      activeSiteId: id,
      draftId,
      generation: 0,
    });
    return { id, draftId };
  };

  const original = await accounts.findOneByOrFail({ id: accountId });
  const blob = await blobs.findOneByOrFail({ accountId });
  const verified = join(currentRoot, "verified", accountId);
  const archivedPath = join(verified, blob.sha256);
  const { uid, gid } = await stat(archivedPath);

  // An unrelated customer keeps every record.
  const neighbourId = randomUUID();
  await accounts.insert({
    ...original,
    id: neighbourId,
    email: `${neighbourId}@example.test`,
    sessionVersion: 2,
  });
  await capacity.upsert({ accountId: neighbourId, allocated: 1 }, [
    "accountId",
  ]);
  const { id: neighbourSiteId } = await addSite(neighbourId, "Neighbour");

  // The selected account changes its profile, credentials and restrictions.
  const currentEmail = `current-${original.email}`;
  await accounts.update(
    { id: accountId },
    {
      email: currentEmail,
      passwordHash: "current-hash",
      sessionVersion: 6,
      loginOtpEnabled: true,
      language: "tr",
      onboardingStatus: "complete",
    },
  );
  await credentials.insert({
    id: randomUUID(),
    accountId,
    name: "Current token",
    digest: "c".repeat(64),
    state: "active",
    createdAt: new Date(),
    expiresAt: null,
  });
  // A newer site took the archived name and address of the restored one.
  await sites.update({ id: siteId }, { name: "Edited", nameKey: "edited" });
  await claims.update({ siteId }, { label: "edited" });
  const extra = await addSite(accountId, "Restored");
  const newContent = "Content of a site created after the backup";
  const newSha256 = createHash("sha256").update(newContent).digest("hex");
  const newBlobId = randomUUID();
  const extraVersionId = randomUUID();
  await writeFile(join(verified, newSha256), newContent);
  await chown(join(verified, newSha256), uid, gid);
  await blobs.insert({
    id: newBlobId,
    accountId,
    sha256: newSha256,
    size: Buffer.byteLength(newContent),
  });
  await versions.insert({
    id: extraVersionId,
    siteId: extra.id,
    number: 1,
    description: "Created after the backup",
    fingerprint: newSha256,
    settings: {},
    createdAt: new Date(),
    previewToken: "9".repeat(48),
    previewGeneration: 0,
    previewRevoked: false,
  });
  await publishing.insert({
    siteId: extra.id,
    lastVersionNumber: 1,
    versionLimit: 5,
    appliedVersionLimit: 5,
    liveVersionId: extraVersionId,
  });
  for (const [snapshotId, path, blobId] of [
    [extraVersionId, "index.html", newBlobId],
    [extra.draftId, "shared.html", blob.id],
  ])
    await files.insert({
      snapshotId,
      siteId: extra.id,
      accountId,
      blobId,
      path,
    });
  await changes.insert({
    id: randomUUID(),
    siteId: extra.id,
    fromLabel: "older",
    toLabel: "restored",
    changedAt: new Date(),
    reversion: false,
  });
  await capacity.upsert({ accountId, allocated: 2, override: 1 }, [
    "accountId",
  ]);

  const neighbour = await snapshot(neighbourId);

  await accounts.update({ id: accountId }, { suspendedAt: new Date() });
  const restricted = await snapshot(accountId);
  await assert.rejects(
    applyScopedAccount(await authorize()),
    /account is no longer eligible/,
  );
  assert.deepEqual(await snapshot(accountId), restricted);
  await accounts.update({ id: accountId }, { suspendedAt: null });

  const options = await authorize();
  const { authorizationId } = options;
  const before = await snapshot(accountId);
  const unchanged = async () => {
    assert.deepEqual(await snapshot(accountId), before);
    assert.ok(await authorization.findOneBy({ id: authorizationId }));
  };

  // A write to any site of the account during the replacement wins.
  let conflictReads = 0;
  await assert.rejects(
    applyScopedAccount({
      ...options,
      verifyBoundary: async () => {
        if (++conflictReads === 2)
          await drafts.update({ id: extra.draftId }, { revision: 4 });
      },
    }),
    (error) =>
      error instanceof Error && "code" in error && error.code === "40001",
  );
  assert.equal(
    (await drafts.findOneByOrFail({ id: extra.draftId })).revision,
    4,
  );
  await drafts.update({ id: extra.draftId }, { revision: 3 });
  await unchanged();

  // A failure after every write rolls the whole account back.
  let boundaryReads = 0;
  await assert.rejects(
    applyScopedAccount({
      ...options,
      verifyBoundary: async (active) => {
        if (++boundaryReads !== 3) return;
        assert.equal(
          await active.getRepository("Site").findOneBy({ id: extra.id }),
          null,
        );
        assert.equal(
          (
            await active
              .getRepository("PasswordAccount")
              .findOneByOrFail({ id: accountId })
          ).language,
          "en",
        );
        throw new Error("Injected pre-commit rollback");
      },
    }),
    /Injected pre-commit rollback/,
  );
  await unchanged();

  const storage = [backupDirectory, currentRoot, archivedRoot];
  const served = await runScopedRestoreWorker(
    current,
    redis,
    state,
    storage,
    options,
  );
  assert.equal(served.code, 0);
  const output = served.result;
  assert.equal(output.replaced, true);
  assert.equal(served.audit?.outcome, "succeeded");
  assert.equal(served.audit?.details?.preRestoreBackupId, output.backup.id);
  const manifest = await readFile(
    join(backupDirectory, "scoped-restores", `${output.backup.id}.json`),
  );
  assert.equal(
    createHash("sha256").update(manifest).digest("hex"),
    output.backup.sha256,
  );
  const previous = JSON.parse(manifest.toString("utf8"));
  assert.equal(previous.state.account.email, currentEmail);
  assert.deepEqual(
    previous.state.sites
      .map(({ site }: { site: { name: string } }) => site.name)
      .sort(),
    ["Edited", "Restored"],
  );
  assert.ok(
    previous.files.some(
      (file: { snapshotId: string; sha256: string }) =>
        file.snapshotId === extraVersionId && file.sha256 === newSha256,
    ),
  );
  for (const secret of ["current-hash", "c".repeat(64), "9".repeat(48)])
    assert.ok(!manifest.toString("utf8").includes(JSON.stringify(secret)));

  const after = await snapshot(accountId);
  assert.deepEqual(after.account, {
    ...before.account,
    language: original.language,
    onboardingStatus: original.onboardingStatus,
    onboardingStep: original.onboardingStep,
  });
  assert.deepEqual(after.credentials, before.credentials);
  assert.deepEqual(
    after.sites.map(({ id, name }) => [id, name]),
    [[siteId, "Restored"]],
  );
  assert.equal(after.capacity?.allocated, 1);
  assert.equal(after.capacity.override, 1);
  assert.equal((await claims.findOneByOrFail({ siteId })).label, "restored");
  const released = await claims.findOneByOrFail({ label: "edited" });
  assert.equal(released.siteId, null);
  assert.ok(released.expiresAt > new Date());
  for (const repository of [drafts, versions, publishing, files, changes])
    assert.equal(await repository.countBy({ siteId: extra.id }), 0);
  assert.equal(await links.countBy({ draftId: extra.draftId }), 0);
  const retired = current.getRepository("RetiredSite");
  assert.deepEqual(await retired.find(), [
    { siteId: extra.id, accountId, lastVersionNumber: 1 },
  ]);
  assert.equal(await blobs.findOneBy({ id: newBlobId }), null);
  assert.deepEqual(
    after.versions.map(({ id }) => id),
    [versionId],
  );
  assert.equal(after.publishing[0]?.lastVersionNumber, 7);
  assert.equal(after.publishing[0]?.liveVersionId, versionId);
  assert.deepEqual(after.files.map(({ path }) => path).sort(), [
    "draft.html",
    "index.html",
  ]);
  const audit = await audits.findOneByOrFail({
    action: "restore.account.replaced",
  });
  assert.equal(audit.actor, adminId);
  assert.equal(audit.details.preRestoreBackupSha256, output.backup.sha256);
  await assert.rejects(
    applyScopedAccount(options),
    /exact restore authorization is unavailable/,
  );
  assert.deepEqual(await snapshot(neighbourId), neighbour);
  console.log(
    "PASS: account replacement refused a restricted owner, kept a concurrent write, rolled back completely and applied once with current credentials, removed newer sites and an unrelated customer preserved.",
  );

  // The account no longer exists here. Its archived site waits in expired trash.
  await files.delete({ accountId });
  await drafts.delete({ siteId });
  await versions.delete({ siteId });
  await publishing.delete({ siteId });
  await changes.delete({ siteId });
  await claims.delete({ siteId });
  await claims.delete({ label: "edited" });
  await sites.delete({ accountId });
  await blobs.delete({ accountId });
  await credentials.delete({ accountId });
  await capacity.delete({ accountId });
  await accounts.delete({ id: accountId });
  assert.equal(await retired.count(), 0);
  await rm(verified, { recursive: true });
  const archivedSites = archived.getRepository("Site");
  const archivedPreferences = archived.getRepository(
    "CustomerNotificationPreference",
  );
  const optOut = {
    accountId,
    type: "usage-summary",
    channel: "email",
    enabled: false,
  };
  await archivedSites.update(
    { id: siteId },
    { state: "trash", trashExpiresAt: new Date(Date.now() - 86_400_000) },
  );
  await archivedPreferences.insert(optOut);
  try {
    const absent = await authorize();
    const deletion = {
      id: randomUUID(),
      accountId,
      state: "permanent",
      dueAt: new Date(),
      occurredAt: new Date(),
    };
    await deletions.insert(deletion);
    await assert.rejects(
      applyScopedAccount(absent),
      /account was permanently deleted/,
    );
    await deletions.delete({ id: deletion.id });
    await accounts.update({ id: neighbourId }, { email: original.email });
    await assert.rejects(
      applyScopedAccount(absent),
      /email is used by another account/,
    );
    assert.equal(await accounts.findOneBy({ id: accountId }), null);
    await accounts.update(
      { id: neighbourId },
      { email: `${neighbourId}@example.test` },
    );
    // Files are installed here, but the returning account is not committed yet.
    let absentReads = 0;
    const previousSweeps = sweeps;
    const { id: backupId } = await applyScopedAccount({
      ...absent,
      verifyBoundary: async () => {
        if (++absentReads === 3) await sweepUploads();
      },
    });
    assert.ok(sweeps >= previousSweeps + 2);
    const empty = JSON.parse(
      await readFile(
        join(backupDirectory, "scoped-restores", `${backupId}.json`),
        "utf8",
      ),
    );
    assert.equal(empty.state.account, null);
    assert.deepEqual([empty.state.sites, empty.files], [[], []]);
  } finally {
    await archivedPreferences.delete({ accountId });
    await archivedSites.update(
      { id: siteId },
      { state: "online", trashExpiresAt: null },
    );
  }
  const returned = await snapshot(accountId);
  assert.deepEqual(returned.account, {
    ...original,
    passwordHash: null,
    passwordRenewalRequired: true,
    sessionVersion: original.sessionVersion + 1,
  });
  assert.deepEqual(returned.preferences, [optOut]);
  assert.deepEqual(returned.credentials, []);
  assert.equal(returned.capacity?.allocated, 0);
  const [trashed] = returned.sites;
  assert.equal(trashed?.state, "trash");
  const remaining = trashed.trashExpiresAt - Date.now();
  assert.ok(remaining > 6.9 * 86_400_000 && remaining <= 7 * 86_400_000);
  assert.equal(returned.claims[0]?.label, "restored");
  assert.equal(returned.files.length, 2);
  assert.equal(
    createHash("sha256")
      .update(await readFile(archivedPath))
      .digest("hex"),
    blob.sha256,
  );
  assert.deepEqual(await snapshot(neighbourId), neighbour);
  console.log(
    "PASS: absent account returned with closed access, kept opt-outs, survived upload sweeps, and its trashed site got a fresh recovery window; permanent deletion and a reused email refused.",
  );

  // Return the fixture to the state that the cutover rehearsal expects.
  await chown(verified, uid, gid);
  await chown(archivedPath, uid, gid);
  await links.delete({ activeSiteId: neighbourSiteId });
  await drafts.delete({ siteId: neighbourSiteId });
  await claims.delete({ siteId: neighbourSiteId });
  await sites.delete({ id: neighbourSiteId });
  await capacity.delete({ accountId: neighbourId });
  await accounts.delete({ id: neighbourId });
  await preferences.delete({ accountId });
  await accounts.update({ id: accountId }, original);
  await sites.update({ id: siteId }, { state: "online", trashExpiresAt: null });
  await capacity.update({ accountId }, { allocated: 1 });
  await publishing.update({ siteId }, { lastVersionNumber: 7 });
} finally {
  redis.disconnect();
  if (archived.isInitialized) await archived.destroy();
  await current.destroy();
}
