import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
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
const { applyScopedVersion } = (await import(
  new URL("../dist/apply-scoped-version.js", import.meta.url).href
)) as typeof import("../src/apply-scoped-version.js");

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
await current.initialize();
try {
  await archived.initialize();
  const siblingId = randomUUID();
  const siblingToken = "d".repeat(48);
  await current.getRepository("SiteVersion").insert({
    id: siblingId,
    siteId,
    number: 2,
    description: "Unrelated sibling version",
    fingerprint: "d".repeat(64),
    settings: {},
    createdAt: new Date(),
    previewToken: siblingToken,
    previewGeneration: 0,
    previewRevoked: false,
  });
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
  const target = { scope: "version", accountId, siteId, versionId } as const;
  const reviewed = await previewScopedRestore(
    current.manager,
    archived.manager,
    target,
    evidence,
    new Date(),
  );
  const command: ScopedRestoreAction = {
    kind: "scoped-restore",
    target,
    reason: "Recover the reviewed fixture",
    backupManifestSha256: evidence.manifestSha256,
    previewSha256: reviewed.previewSha256,
  };
  const grant = await current.transaction((manager) =>
    authorizeScopedRestore(
      manager,
      actor,
      serializeScopedRestoreAction(command),
      new Date(),
      Date.now() + 300_000,
    ),
  );
  const versions = current.getRepository("SiteVersion");
  const authorization = current.getRepository("ScopedRestoreAuthorization");
  const files = current.getRepository("FileReference");
  const before = await versions.findOneByOrFail({ id: versionId });
  const currentPath = async () =>
    (await files.findOneByOrFail({ snapshotId: versionId })).path;
  const options = {
    current,
    archived,
    actor,
    authorizationId: grant.id,
    requestId: randomUUID(),
    command,
    evidence,
    currentFiles: new PrivateUploadFiles(currentRoot, "restore-staging"),
    archivedFiles: new PrivateUploadFiles(archivedRoot),
    backupDirectory,
    verifyBoundary: async () => {},
  };

  await versions.update({ id: versionId }, { description: "Concurrent edit" });
  await assert.rejects(
    applyScopedVersion(options),
    /changed after the preview/,
  );
  assert.equal(
    (await versions.findOneByOrFail({ id: versionId })).description,
    "Concurrent edit",
  );
  assert.equal(await currentPath(), "current-only.html");
  assert.ok(await authorization.findOneBy({ id: grant.id }));
  await versions.update({ id: versionId }, { description: before.description });
  // An expired grant is neither claimed nor extended.
  const expired = new Date(Date.now() - 1000);
  await authorization.update({ id: grant.id }, { expiresAt: expired });
  await assert.rejects(applyScopedVersion(options), /authorization/i);
  assert.equal(await currentPath(), "current-only.html");
  const refusedGrant = await authorization.findOneByOrFail({ id: grant.id });
  assert.equal(refusedGrant.claimedAt, null);
  assert.deepEqual(refusedGrant.expiresAt, expired);
  await authorization.update(
    { id: grant.id },
    { expiresAt: new Date(grant.expiresAt) },
  );
  await assert.rejects(
    applyScopedVersion({ ...options, backupDirectory: "/dev/null" }),
  );
  assert.equal(await currentPath(), "current-only.html");
  assert.ok(await authorization.findOneBy({ id: grant.id }));

  let conflictReads = 0;
  await assert.rejects(
    applyScopedVersion({
      ...options,
      verifyBoundary: async () => {
        if (++conflictReads === 2)
          await versions.update(
            { id: versionId },
            { description: "Committed during replacement" },
          );
      },
    }),
    (error) =>
      error instanceof Error && "code" in error && error.code === "40001",
  );
  assert.equal(
    (await versions.findOneByOrFail({ id: versionId })).description,
    "Committed during replacement",
  );
  assert.equal(await currentPath(), "current-only.html");
  assert.ok(await authorization.findOneBy({ id: grant.id }));
  await versions.update({ id: versionId }, { description: before.description });

  let boundaryReads = 0;
  await assert.rejects(
    applyScopedVersion({
      ...options,
      verifyBoundary: async (active) => {
        if (++boundaryReads !== 3) return;
        assert.equal(
          await active
            .getRepository("ScopedRestoreAuthorization")
            .findOneBy({ id: grant.id }),
          null,
        );
        assert.equal(
          (
            await active
              .getRepository("FileReference")
              .findOneByOrFail({ snapshotId: versionId })
          ).path,
          "index.html",
        );
        assert.equal(
          (
            await active
              .getRepository("SiteVersion")
              .findOneByOrFail({ id: versionId })
          ).previewRevoked,
          true,
        );
        throw new Error("Injected pre-commit rollback");
      },
    }),
    /Injected pre-commit rollback/,
  );
  assert.equal(await currentPath(), "current-only.html");
  assert.equal(
    (await versions.findOneByOrFail({ id: versionId })).previewToken,
    before.previewToken,
  );
  assert.ok(await authorization.findOneBy({ id: grant.id }));
  assert.equal(
    await current
      .getRepository("AdminAudit")
      .countBy({ action: "restore.version.replaced" }),
    0,
  );

  const storage = [backupDirectory, currentRoot, archivedRoot];
  const refused = await runScopedRestoreWorker(current, redis, state, storage, {
    ...options,
    requestId: randomUUID(),
    actor: { ...actor, sessionDigest: adminSessionDigest("another session") },
  });
  assert.equal(refused.code, 1);
  assert.equal(refused.audit?.outcome, "failed");
  assert.equal(refused.audit?.action, "restore.version.failed");
  assert.equal(await currentPath(), "current-only.html");
  assert.ok(await authorization.findOneBy({ id: grant.id }));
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
  assert.equal(previous.files[0].path, "current-only.html");
  assert.ok(!manifest.toString("utf8").includes(before.previewToken));
  assert.equal(await currentPath(), "index.html");
  assert.equal(await authorization.findOneBy({ id: grant.id }), null);
  const after = await versions.findOneByOrFail({ id: versionId });
  assert.equal(after.previewRevoked, true);
  assert.notEqual(after.previewToken, before.previewToken);
  assert.equal(
    (await versions.findOneByOrFail({ id: siblingId })).previewToken,
    siblingToken,
  );
  assert.equal(
    (await current.getRepository("PublishingSite").findOneByOrFail({ siteId }))
      .lastVersionNumber,
    7,
  );
  const audit = await current
    .getRepository("AdminAudit")
    .findOneByOrFail({ action: "restore.version.replaced" });
  assert.equal(audit.actor, adminId);
  assert.equal(audit.details.preRestoreBackupSha256, output.backup.sha256);
  await assert.rejects(
    applyScopedVersion(options),
    /exact restore authorization is unavailable/,
  );
  assert.equal(
    await current
      .getRepository("AdminAudit")
      .countBy({ action: "restore.version.replaced" }),
    1,
  );

  await current
    .getRepository("PublishingSite")
    .update({ siteId }, { liveVersionId: null });
  await files.delete({ snapshotId: versionId });
  await versions.delete({ id: versionId });
  const absentCommand: ScopedRestoreAction = {
    ...command,
    previewSha256: (
      await previewScopedRestore(
        current.manager,
        archived.manager,
        target,
        evidence,
        new Date(),
      )
    ).previewSha256,
  };
  const absentGrant = await current.transaction((manager) =>
    authorizeScopedRestore(
      manager,
      actor,
      serializeScopedRestoreAction(absentCommand),
      new Date(),
      Date.now() + 300_000,
    ),
  );
  const absentOptions = {
    ...options,
    command: absentCommand,
    authorizationId: absentGrant.id,
    requestId: randomUUID(),
  };
  const deletions = current.getRepository("VersionDeletionLedger");
  await deletions.insert({
    accountId,
    siteId,
    versionId,
    versionNumber: 1,
    requestedAt: new Date(),
  });
  await assert.rejects(
    applyScopedVersion(absentOptions),
    /permanently deleted/,
  );
  await deletions.delete({ versionId });
  assert.equal(
    (await authorization.findOneByOrFail({ id: absentGrant.id })).claimedAt,
    null,
  );
  await assert.rejects(
    applyScopedVersion({ ...absentOptions, backupDirectory: "/dev/null" }),
  );
  const claimed = await authorization.findOneByOrFail({ id: absentGrant.id });
  assert.ok(claimed.claimedAt);
  const absentBackup = await applyScopedVersion(absentOptions);
  const emptyState = JSON.parse(
    await readFile(
      join(backupDirectory, "scoped-restores", `${absentBackup.id}.json`),
      "utf8",
    ),
  );
  assert.equal(emptyState.state.version, null);
  assert.deepEqual(emptyState.files, []);
  const recovered = await versions.findOneByOrFail({ id: versionId });
  assert.equal(recovered.number, 1);
  assert.equal(recovered.previewRevoked, true);
  assert.notEqual(recovered.previewToken, before.previewToken);
  assert.equal(await currentPath(), "index.html");
  assert.equal(await authorization.findOneBy({ id: absentGrant.id }), null);
  const publication = await current
    .getRepository("PublishingSite")
    .findOneByOrFail({ siteId });
  assert.equal(publication.liveVersionId, null);
  assert.equal(publication.lastVersionNumber, 7);
  await current
    .getRepository("PublishingSite")
    .update({ siteId }, { liveVersionId: versionId });
  console.log(
    "PASS: absent version restored under its original number after a bounded grant claim; permanent deletion refused.",
  );
  console.log(
    "PASS: verified scoped prior backup, stale preview conflict, atomic rollback, single-use version execution and scoped preview revocation.",
  );
} finally {
  redis.disconnect();
  if (archived.isInitialized) await archived.destroy();
  await current.destroy();
}
