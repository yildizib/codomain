import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  createEmptySiteDraft,
  readDraftSnapshot,
  releaseSnapshotFiles,
  resetSiteDraft,
} from "@codomain/content/composition";
import {
  protectPendingVersionDeletions,
  recordPendingVersionDeletions,
} from "@codomain/operations/composition";
import {
  captureSiteVersion,
  changePublication,
  changeVersionLifecycle,
  ensureDraftLink,
  invalidateRestoredPrivateLinks,
  issueVersionPreview,
  listSiteVersions,
  readActiveDraftLink,
  readPreview,
  resetDraftVersion,
} from "@codomain/publishing/composition";
import {
  lockOwnedActiveSite,
  setOwnedSiteOnline,
} from "@codomain/sites/composition";
import { lockAccountCapacity } from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const accountId = randomUUID();
  const now = new Date();
  await database.getRepository("PasswordAccount").insert({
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

  for (const limit of [2, 50]) {
    const siteId = randomUUID();
    await database.getRepository("Site").insert({
      id: siteId,
      accountId,
      name: siteId,
      nameKey: siteId,
      state: "offline",
      createdAt: now,
    });
    const versions = Array.from({ length: limit }, (_, index) => ({
      id: randomUUID(),
      siteId,
      number: index + 1,
      description: "Retained fixture",
      fingerprint: String(index).padStart(64, "0"),
      settings: {},
      createdAt: now,
      previewToken:
        `${index}`.padStart(48, "0").slice(0, 44) +
        limit.toString().padStart(2, "0") +
        `${index}`.padStart(2, "0"),
      previewGeneration: 0,
      previewRevoked: false,
      trashExpiresAt: null,
    }));
    const live = versions[0];
    const evictionTarget = versions[1];
    assert.ok(live && evictionTarget);
    await database.getRepository("SiteVersion").insert(versions);
    await database.getRepository("PublishingSite").insert({
      siteId,
      lastVersionNumber: limit,
      versionLimit: limit,
      appliedVersionLimit: limit,
      liveVersionId: live.id,
    });
    const draftId = await createEmptySiteDraft(database.manager, siteId, now);
    const draftBlob = randomUUID();
    const targetBlob = randomUUID();
    await database.getRepository("VerifiedBlob").insert([
      {
        id: draftBlob,
        accountId,
        sha256: randomUUID().replaceAll("-", "").repeat(2),
        size: 12,
      },
      {
        id: targetBlob,
        accountId,
        sha256: randomUUID().replaceAll("-", "").repeat(2),
        size: 13,
      },
    ]);
    await database.getRepository("FileReference").insert([
      {
        siteId,
        accountId,
        snapshotId: draftId,
        path: "index.html",
        blobId: draftBlob,
      },
      {
        siteId,
        accountId,
        snapshotId: live.id,
        path: "index.html",
        blobId: targetBlob,
      },
      {
        siteId,
        accountId,
        snapshotId: evictionTarget.id,
        path: "index.html",
        blobId: targetBlob,
      },
    ]);
    const run = <Result>(
      execute: (manager: typeof database.manager) => Promise<Result>,
    ) =>
      database.transaction(async (manager) => {
        await lockAccountCapacity(manager, accountId);
        assert.equal(
          await lockOwnedActiveSite(
            manager,
            accountId,
            siteId,
            "pessimistic_write",
          ),
          true,
        );
        return execute(manager);
      });
    const draft = {
      accountId,
      siteId,
      snapshotId: draftId,
      revision: 1,
      settings: {},
    };
    await assert.rejects(
      run(async (manager) => {
        const result = await changePublication(
          manager,
          siteId,
          { kind: "publish", versionId: evictionTarget.id },
          {
            verify: async () => true,
            setOnline: (online) =>
              setOwnedSiteOnline(manager, accountId, siteId, online),
          },
        );
        assert.equal(result.status, "published");
        assert.equal(
          await readPreview(manager, siteId, evictionTarget.previewToken, 0),
          null,
        );
        throw new Error("fixture publication interruption");
      }),
      /fixture publication interruption/,
    );
    const previous = await database
      .getRepository("PublishingSite")
      .findOneByOrFail({ siteId });
    assert.equal(previous.liveVersionId, live.id);
    assert.equal(
      (await database.getRepository("Site").findOneByOrFail({ id: siteId }))
        .state,
      "offline",
    );
    assert.ok(
      await readPreview(
        database.manager,
        siteId,
        evictionTarget.previewToken,
        0,
      ),
    );
    assert.ok(
      await database.getRepository("SiteDraft").existsBy({ id: draftId }),
    );
    const reset = (
      target: string,
      decision?: { action: "save"; description: string },
    ) =>
      run((manager) =>
        resetDraftVersion(
          manager,
          draft,
          {
            target: { kind: "version", versionId: target },
            decision,
          },
          0,
          now,
          { snapshot: readDraftSnapshot, reset: resetSiteDraft },
        ),
      );
    assert.deepEqual(await reset(evictionTarget.id), {
      status: "decision-required",
    });
    assert.deepEqual(
      await reset(evictionTarget.id, {
        action: "save",
        description: "Rejected",
      }),
      { status: "target-would-be-evicted" },
    );
    assert.deepEqual(
      await run((manager) =>
        changePublication(
          manager,
          siteId,
          { kind: "publish", versionId: evictionTarget.id },
          {
            verify: async () => true,
            setOnline: (online) =>
              setOwnedSiteOnline(manager, accountId, siteId, online),
            replaceDraft: () =>
              resetDraftVersion(
                manager,
                draft,
                {
                  target: { kind: "version", versionId: evictionTarget.id },
                  decision: {
                    action: "save",
                    description: "Protect rollback target",
                  },
                },
                0,
                now,
                { snapshot: readDraftSnapshot, reset: resetSiteDraft },
              ),
          },
        ),
      ),
      { status: "target-would-be-evicted" },
    );
    assert.ok(
      await readPreview(
        database.manager,
        siteId,
        evictionTarget.previewToken,
        0,
      ),
    );
    assert.equal(
      await database.getRepository("SiteDraft").existsBy({ id: draftId }),
      true,
    );
    await assert.rejects(
      run((manager) =>
        captureSiteVersion(
          manager,
          {
            siteId,
            description: "Rejected transaction",
            fingerprint: "f".repeat(64),
            settings: {},
            createdAt: now,
            previewGeneration: 0,
          },
          async () => {
            throw new Error("fixture interruption");
          },
        ),
      ),
      /fixture interruption/,
    );
    assert.ok(
      await readPreview(
        database.manager,
        siteId,
        evictionTarget.previewToken,
        0,
      ),
    );
    assert.equal(
      (await listSiteVersions(database.manager, siteId)).length,
      limit,
    );

    const result = await reset(live.id, {
      action: "save",
      description: "Preserved draft",
    });
    assert.equal(result.status, "reset");
    assert.notEqual(result.draftId, draftId);
    const retained = await listSiteVersions(database.manager, siteId);
    assert.equal(retained[0]?.number, limit + 1);
    assert.equal(
      retained
        .find(({ id }) => id === evictionTarget.id)
        ?.trashExpiresAt?.getTime(),
      now.getTime() + 604_800_000,
    );
    assert.equal(
      await readPreview(
        database.manager,
        siteId,
        evictionTarget.previewToken,
        0,
      ),
      null,
    );
    assert.equal(
      (
        await database
          .getRepository("PublishingSite")
          .findOneByOrFail({ siteId })
      ).liveVersionId,
      live.id,
    );
    const lifecycle = (command: Parameters<typeof changeVersionLifecycle>[2]) =>
      run((manager) =>
        changeVersionLifecycle(
          manager,
          siteId,
          command,
          now,
          (_ids, versions) =>
            recordPendingVersionDeletions(
              manager,
              { accountId, siteId },
              versions,
              now,
            ),
        ),
      );
    assert.deepEqual(
      await lifecycle({ action: "restore", versionId: evictionTarget.id }),
      { status: "version-limit" },
    );
    assert.deepEqual(await lifecycle({ action: "trash", versionId: live.id }), {
      status: "live-version",
    });
    const removedVersion = retained[0];
    assert.ok(removedVersion);
    assert.deepEqual(
      await lifecycle({ action: "trash", versionId: removedVersion.id }),
      { status: "trashed" },
    );
    assert.deepEqual(
      await lifecycle({ action: "restore", versionId: evictionTarget.id }),
      { status: "restored" },
    );
    assert.equal(
      await readPreview(
        database.manager,
        siteId,
        evictionTarget.previewToken,
        0,
      ),
      null,
    );
    assert.deepEqual(
      await lifecycle({ action: "purge", versionIds: [removedVersion.id] }),
      { status: "purged" },
    );
    assert.equal(
      await database.getRepository("VerifiedBlob").existsBy({ id: targetBlob }),
      true,
    );
    assert.equal(
      await database.getRepository("VerifiedBlob").existsBy({ id: draftBlob }),
      true,
    );
    assert.equal(
      (await listSiteVersions(database.manager, siteId)).some(
        ({ id }) => id === removedVersion.id,
      ),
      false,
    );
    const reclaim = async (
      transaction: Parameters<typeof releaseSnapshotFiles>[0],
      owner: Parameters<typeof releaseSnapshotFiles>[1],
      id: string,
    ) => {
      await lockAccountCapacity(transaction, owner.accountId);
      await releaseSnapshotFiles(transaction, owner, [id]);
    };
    await assert.rejects(
      protectPendingVersionDeletions(
        database.manager,
        "/fixture",
        async () => {
          throw new Error("witness unavailable");
        },
        reclaim,
      ),
      /witness unavailable/,
    );
    assert.equal(
      await database.getRepository("VerifiedBlob").existsBy({ id: draftBlob }),
      true,
    );
    await protectPendingVersionDeletions(
      database.manager,
      "/fixture",
      async (_directory, filename, record) => {
        assert.equal(filename, `version-${removedVersion.id}.json`);
        assert.deepEqual(record, {
          kind: "version",
          accountId,
          siteId,
          versionId: removedVersion.id,
          versionNumber: removedVersion.number,
          at: now,
        });
      },
      reclaim,
    );
    assert.equal(
      await database.getRepository("VerifiedBlob").existsBy({ id: draftBlob }),
      false,
    );
    console.log(
      "PASS: a permanently removed version stays inaccessible and retains its bytes until independent protection succeeds.",
    );
    const next = await run((manager) =>
      captureSiteVersion(
        manager,
        {
          siteId,
          description: "After purge",
          fingerprint: "e".repeat(64),
          settings: {},
          createdAt: now,
          previewGeneration: 0,
        },
        async () => {},
      ),
    );
    assert.equal(next.status, "captured");
    assert.equal(next.version.number, limit + 2);
    let restoredVersionId = next.version.id;
    if (limit === 2) {
      await database
        .getRepository("PublishingSite")
        .update({ siteId }, { appliedVersionLimit: 50 });
      const afterLimitReduction = () =>
        run((manager) =>
          captureSiteVersion(
            manager,
            {
              siteId,
              description: "After limit reduction",
              fingerprint: "d".repeat(64),
              settings: {},
              createdAt: now,
              previewGeneration: 0,
            },
            async () => {},
          ),
        );
      assert.deepEqual(await afterLimitReduction(), {
        status: "version-limit",
      });
      assert.deepEqual(
        await lifecycle({ action: "trash", versionId: next.version.id }),
        { status: "trashed" },
      );
      const resumed = await afterLimitReduction();
      assert.equal(resumed.status, "captured");
      assert.equal(resumed.version.number, limit + 3);
      restoredVersionId = resumed.version.id;
      assert.equal(
        (
          await database
            .getRepository("PublishingSite")
            .findOneByOrFail({ siteId })
        ).appliedVersionLimit,
        2,
      );
    }
    const restoredVersion = await database
      .getRepository("SiteVersion")
      .findOneByOrFail({ siteId, id: restoredVersionId });
    const oldDraftLink = await run((manager) =>
      ensureDraftLink(manager, siteId, result.draftId, 0),
    );
    const publishing = database.getRepository("PublishingSite");
    const priorSelection = await publishing.findOneByOrFail({ siteId });

    await database.transaction(invalidateRestoredPrivateLinks);
    await database.transaction(invalidateRestoredPrivateLinks);

    assert.equal(
      await readActiveDraftLink(database.manager, siteId, result.draftId, 0),
      null,
    );
    assert.equal(
      await readPreview(
        database.manager,
        siteId,
        restoredVersion.previewToken,
        restoredVersion.previewGeneration,
      ),
      null,
    );
    assert.deepEqual(
      await publishing.findOneByOrFail({ siteId }),
      priorSelection,
    );
    assert.notEqual(
      await run((manager) =>
        ensureDraftLink(manager, siteId, result.draftId, 0),
      ),
      oldDraftLink,
    );
    const newPreview = await run((manager) =>
      issueVersionPreview(manager, siteId, restoredVersion.id, 0),
    );
    assert.equal(newPreview.status, "preview-ready");
    assert.notEqual(newPreview.token, restoredVersion.previewToken);
  }
  console.log(
    "PASS: PostgreSQL version limits 2 and 50 protect live and reset targets, roll back failed capture, retain shared blobs, preserve preview revocation and never reuse purged version numbers",
  );
  console.log(
    "PASS: recovery invalidates existing private links idempotently, preserves publication, and allows new links.",
  );
} finally {
  await database.destroy();
}
