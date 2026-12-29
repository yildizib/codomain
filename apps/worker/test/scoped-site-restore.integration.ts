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
const { applyScopedSite } = (await import(
  new URL("../dist/apply-scoped-site.js", import.meta.url).href
)) as typeof import("../src/apply-scoped-site.js");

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
const target = { scope: "site", accountId, siteId } as const;
await current.initialize();
try {
  await archived.initialize();
  const sites = current.getRepository("Site");
  const claims = current.getRepository("HostnameClaim");
  const drafts = current.getRepository("SiteDraft");
  const leases = current.getRepository("DraftLease");
  const links = current.getRepository("DraftLink");
  const versions = current.getRepository("SiteVersion");
  const publishing = current.getRepository("PublishingSite");
  const files = current.getRepository("FileReference");
  const blobs = current.getRepository("VerifiedBlob");
  const capacity = current.getRepository("SiteCapacity");
  const changes = current.getRepository("SiteAddressChange");
  const deletions = current.getRepository("SiteDeletionLedger");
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
      reason: "Recover the reviewed site fixture",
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
      currentFiles: new PrivateUploadFiles(currentRoot, "restore-staging"),
      archivedFiles: new PrivateUploadFiles(archivedRoot),
      backupDirectory,
      verifyBoundary: async () => {},
    };
  };

  // Everything the replacement may touch, for exact before and after comparison.
  const snapshot = async (id: string) => ({
    site: await sites.findOneBy({ id }),
    claims: await claims.find({
      where: [{ siteId: id }, { formerSiteId: id }],
      order: { label: "ASC" },
    }),
    draft: await drafts.findOneBy({ siteId: id }),
    links: await links.findBy({ activeSiteId: id }),
    leases: await leases.count(),
    versions: await versions.find({
      where: { siteId: id },
      order: { number: "ASC" },
    }),
    publishing: await publishing.findOneBy({ siteId: id }),
    files: await files.find({
      where: { siteId: id },
      order: { snapshotId: "ASC", path: "ASC" },
    }),
    changes: await changes.countBy({ siteId: id }),
    audits: await audits.countBy({ action: "restore.site.replaced" }),
  });

  const blob = await blobs.findOneByOrFail({ accountId });
  const verified = join(currentRoot, "verified", accountId);
  const archivedPath = join(verified, blob.sha256);
  const { uid, gid } = await stat(archivedPath);

  // An unrelated site of the same owner keeps its address, draft and link.
  const neighbourId = randomUUID();
  const neighbourDraftId = randomUUID();
  await sites.insert({
    id: neighbourId,
    accountId,
    name: "Neighbour",
    nameKey: "neighbour",
    state: "online",
    createdAt: new Date(),
  });
  await claims.insert({ label: "neighbour", siteId: neighbourId });
  await drafts.insert({
    id: neighbourDraftId,
    siteId: neighbourId,
    revision: 3,
    createdAt: new Date(),
    settings: {},
  });
  await files.insert({
    snapshotId: neighbourDraftId,
    siteId: neighbourId,
    accountId,
    blobId: blob.id,
    path: "neighbour.html",
  });
  await links.insert({
    token: "e".repeat(48),
    activeSiteId: neighbourId,
    draftId: neighbourDraftId,
    generation: 0,
  });

  // The selected site gets newer settings, address, limits, draft and link.
  const suspendedAt = new Date();
  const editedDraftId = randomUUID();
  const editedToken = "f".repeat(48);
  const newContent = "Current-only draft content";
  const newSha256 = createHash("sha256").update(newContent).digest("hex");
  const newBlobId = randomUUID();
  await writeFile(join(verified, newSha256), newContent);
  await chown(join(verified, newSha256), uid, gid);
  await sites.update(
    { id: siteId },
    {
      name: "Edited",
      nameKey: "edited",
      description: "Changed after the backup",
      liveIndexing: false,
      linkGeneration: 4,
      suspendedAt,
    },
  );
  await claims.update({ label: "restored" }, { label: "edited" });
  await publishing.update(
    { siteId },
    { versionLimit: 9, appliedVersionLimit: 9 },
  );
  await drafts.delete({ siteId });
  await files.delete({ siteId, path: "draft.html" });
  await drafts.insert({
    id: editedDraftId,
    siteId,
    revision: 8,
    createdAt: new Date(),
    settings: {},
  });
  await blobs.insert({
    id: newBlobId,
    accountId,
    sha256: newSha256,
    size: Buffer.byteLength(newContent),
  });
  await files.insert({
    snapshotId: editedDraftId,
    siteId,
    accountId,
    blobId: newBlobId,
    path: "current-draft.html",
  });
  await leases.insert({
    draftId: editedDraftId,
    id: randomUUID(),
    workSessionId: randomUUID(),
    tokenId: randomUUID(),
    activityExpiresAt: new Date(Date.now() + 600_000),
    released: false,
  });
  await links.insert({
    token: editedToken,
    activeSiteId: siteId,
    draftId: editedDraftId,
    generation: 4,
  });
  assert.equal(await versions.countBy({ siteId }), 2);

  // Another site holds the archived address: refuse without any change.
  await claims.update({ label: "neighbour" }, { label: "restored" });
  const options = await authorize();
  const { authorizationId } = options;
  const before = await snapshot(siteId);
  const unchanged = async () => {
    assert.deepEqual(await snapshot(siteId), before);
    assert.ok(await authorization.findOneBy({ id: authorizationId }));
    assert.ok(await blobs.findOneBy({ id: newBlobId }));
  };
  await assert.rejects(
    applyScopedSite(options),
    /site address is not available/,
  );
  await unchanged();
  await claims.update({ label: "restored" }, { label: "neighbour" });
  const neighbour = await snapshot(neighbourId);

  // A draft write that commits during the replacement wins.
  let conflictReads = 0;
  await assert.rejects(
    applyScopedSite({
      ...options,
      verifyBoundary: async () => {
        if (++conflictReads === 2)
          await drafts.update({ id: editedDraftId }, { revision: 9 });
      },
    }),
    (error) =>
      error instanceof Error && "code" in error && error.code === "40001",
  );
  assert.equal(
    (await drafts.findOneByOrFail({ id: editedDraftId })).revision,
    9,
  );
  await drafts.update({ id: editedDraftId }, { revision: 8 });
  await unchanged();

  // A failure after every write rolls the whole site back.
  let boundaryReads = 0;
  await assert.rejects(
    applyScopedSite({
      ...options,
      verifyBoundary: async (active) => {
        if (++boundaryReads !== 3) return;
        assert.equal(
          (await active.getRepository("Site").findOneByOrFail({ id: siteId }))
            .name,
          "Restored",
        );
        assert.equal(
          await active
            .getRepository("ScopedRestoreAuthorization")
            .findOneBy({ id: authorizationId }),
          null,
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
  assert.equal(previous.state.site.name, "Edited");
  assert.equal(previous.state.site.label, "edited");
  assert.equal(previous.state.versions.length, 2);
  assert.ok(
    previous.files.some(
      (file: { snapshotId: string; path: string; sha256: string }) =>
        file.snapshotId === editedDraftId &&
        file.path === "current-draft.html" &&
        file.sha256 === newSha256,
    ),
  );
  // Whole values: the sibling's fixture token is part of its fingerprint.
  for (const token of [
    editedToken,
    ...before.versions.map(({ previewToken }) => previewToken),
  ])
    assert.ok(!manifest.toString("utf8").includes(JSON.stringify(token)));

  const site = await sites.findOneByOrFail({ id: siteId });
  assert.equal(site.name, "Restored");
  assert.equal(site.description, null);
  assert.equal(site.liveIndexing, true);
  assert.ok(site.linkGeneration > 4);
  assert.deepEqual(site.suspendedAt, suspendedAt);
  assert.equal((await claims.findOneByOrFail({ siteId })).label, "restored");
  const released = await claims.findOneByOrFail({ label: "edited" });
  assert.equal(released.siteId, null);
  assert.equal(released.formerSiteId, siteId);
  assert.ok(released.expiresAt > new Date());
  const publication = await publishing.findOneByOrFail({ siteId });
  assert.equal(publication.lastVersionNumber, 7);
  assert.equal(publication.versionLimit, 9);
  assert.equal(publication.liveVersionId, versionId);
  const [restoredVersion, ...others] = await versions.findBy({ siteId });
  assert.equal(others.length, 0);
  assert.equal(restoredVersion?.id, versionId);
  assert.equal(restoredVersion.previewRevoked, true);
  assert.ok(
    before.versions.every(
      ({ previewToken }) => previewToken !== restoredVersion.previewToken,
    ),
  );
  const draft = await drafts.findOneByOrFail({ siteId });
  const archivedDraft = await archived
    .getRepository("SiteDraft")
    .findOneByOrFail({ siteId });
  assert.ok(![editedDraftId, archivedDraft.id].includes(draft.id));
  assert.deepEqual(
    (await files.findBy({ siteId }))
      .map(({ snapshotId, path }) => [snapshotId, path])
      .sort(),
    [
      [draft.id, "draft.html"],
      [versionId, "index.html"],
    ].sort(),
  );
  assert.equal(await leases.count(), 0);
  assert.equal(await links.countBy({ activeSiteId: siteId }), 0);
  assert.equal(await blobs.findOneBy({ id: newBlobId }), null);
  const audit = await audits.findOneByOrFail({
    action: "restore.site.replaced",
  });
  assert.equal(audit.actor, adminId);
  assert.equal(audit.details.preRestoreBackupSha256, output.backup.sha256);
  await assert.rejects(
    applyScopedSite(options),
    /exact restore authorization is unavailable/,
  );
  assert.deepEqual(await snapshot(neighbourId), {
    ...neighbour,
    leases: 0,
    audits: 1,
  });
  console.log(
    "PASS: site replacement refused a taken address, kept a concurrent draft write, rolled back completely and applied once with current restrictions, floor and unrelated site preserved.",
  );

  // The site no longer exists here, including its installed file.
  await files.delete({ siteId });
  await drafts.delete({ siteId });
  await versions.delete({ siteId });
  await publishing.delete({ siteId });
  await claims.delete({ siteId });
  await claims.delete({ formerSiteId: siteId });
  await sites.delete({ id: siteId });
  await files.delete({ siteId: neighbourId });
  await blobs.delete({ id: blob.id });
  await rm(archivedPath);
  await capacity.upsert({ accountId, allocated: 1, override: 1 }, [
    "accountId",
  ]);
  // An earlier account restore removed the site after its version 12.
  const retired = current.getRepository("RetiredSite");
  await retired.insert({ siteId, accountId, lastVersionNumber: 12 });
  const absent = await authorize();
  await deletions.insert({ siteId, requestedAt: new Date() });
  await assert.rejects(applyScopedSite(absent), /permanently deleted/);
  await deletions.delete({ siteId });
  assert.equal(await sites.findOneBy({ id: siteId }), null);
  const absentBackup = await applyScopedSite(absent);
  const emptyState = JSON.parse(
    await readFile(
      join(backupDirectory, "scoped-restores", `${absentBackup.id}.json`),
      "utf8",
    ),
  );
  assert.equal(emptyState.state.site, null);
  assert.deepEqual(emptyState.files, []);
  assert.equal(
    (await sites.findOneByOrFail({ id: siteId })).accountId,
    accountId,
  );
  assert.equal((await claims.findOneByOrFail({ siteId })).label, "restored");
  const returned = await publishing.findOneByOrFail({ siteId });
  assert.equal(returned.liveVersionId, versionId);
  assert.equal(returned.lastVersionNumber, 12);
  assert.equal(await retired.count(), 0);
  assert.equal(await files.countBy({ siteId }), 2);
  assert.equal(
    createHash("sha256")
      .update(await readFile(archivedPath))
      .digest("hex"),
    blob.sha256,
  );
  const usage = await capacity.findOneByOrFail({ accountId });
  assert.equal(usage.allocated, 2);
  assert.equal(usage.override, 1);
  console.log(
    "PASS: absent site restored with its address, files and publication above the site limit, and its version numbers continue after the last one used; permanent deletion refused.",
  );

  // Return the fixture to the state that the cutover rehearsal expects.
  await chown(archivedPath, uid, gid);
  await links.delete({ activeSiteId: neighbourId });
  await drafts.delete({ siteId: neighbourId });
  await claims.delete({ siteId: neighbourId });
  await sites.delete({ id: neighbourId });
  await capacity.update({ accountId }, { allocated: 1, override: null });
  await publishing.update({ siteId }, { lastVersionNumber: 7 });
} finally {
  redis.disconnect();
  if (archived.isInitialized) await archived.destroy();
  await current.destroy();
}
