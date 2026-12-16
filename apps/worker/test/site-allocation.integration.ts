import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createEmptySiteDraft,
  discardSiteDraftLease,
} from "@codomain/content/composition";
import { lockVerifiedSiteOwner } from "@codomain/identity/composition";
import {
  recordSiteCreation,
  recordSiteActivity,
  recordPendingSiteDeletion,
  runSiteMutation,
} from "@codomain/operations/composition";
import { AllocateSite, ChangeSiteAddress } from "@codomain/sites";
import {
  PostgresSiteAddress,
  PostgresSiteAllocation,
  PostgresSitePurge,
  PostgresSiteTrash,
} from "@codomain/sites/composition";
import {
  lockSiteCapacity,
  readSiteAddressChangeLimit,
} from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const { sweepSiteDeletions } = (await import(
  new URL("../dist/site-deletion.js", import.meta.url).href
)) as typeof import("../src/site-deletion.ts");
const first = createWorkerDatabase(process.env);
const second = createWorkerDatabase(process.env);
await first.initialize();
try {
  await second.initialize();
  const owner = randomUUID();
  const another = randomUUID();
  const pending = randomUUID();
  const now = new Date();
  await first.getRepository("PasswordAccount").insert(
    [owner, another, pending].map((id) => ({
      id,
      email: `${id}@example.test`,
      passwordHash: null,
      language: "en",
      termsVersion: "fixture",
      privacyVersion: "fixture",
      acceptedAt: now,
      verifiedAt: id === pending ? null : now,
      sessionVersion: 0,
      loginOtpEnabled: false,
    })),
  );
  const ports = {
    lockCapacity: lockSiteCapacity,
    lockEligibleOwner: lockVerifiedSiteOwner,
    createDraft: createEmptySiteDraft,
    recordActivity: recordSiteCreation,
  };
  const mandatory = new Set(["panel"]);
  const a = new AllocateSite(
    new PostgresSiteAllocation(first, ports, mandatory),
  );
  const b = new AllocateSite(
    new PostgresSiteAllocation(second, ports, mandatory),
  );
  const create = (useCase: AllocateSite, accountId: string, label: string) =>
    useCase.create({ accountId, channel: "panel" }, { name: label, label });

  const addressRace = await Promise.all([
    create(a, owner, "shared-address"),
    create(b, another, "shared-address"),
  ]);
  assert.deepEqual(addressRace.map(({ status }) => status).sort(), [
    "address-unavailable",
    "created",
  ]);
  const winner = addressRace[0]?.status === "created" ? owner : another;
  for (let n = 1; n <= 3; n++) {
    assert.equal((await create(a, winner, `filler-${n}`)).status, "created");
  }
  const slotRace = await Promise.all([
    create(a, winner, "last-slot-a"),
    create(b, winner, "last-slot-b"),
  ]);
  assert.deepEqual(slotRace.map(({ status }) => status).sort(), [
    "capacity",
    "created",
  ]);
  assert.equal(
    (await create(a, pending, "pending-address")).status,
    "owner-ineligible",
  );
  assert.equal(
    (await create(a, another, "panel")).status,
    "address-unavailable",
  );

  const rollback = new AllocateSite(
    new PostgresSiteAllocation(
      first,
      {
        ...ports,
        async recordActivity() {
          throw new Error("site activity rollback fixture");
        },
      },
      mandatory,
    ),
  );
  const loser = winner === owner ? another : owner;
  await assert.rejects(
    create(rollback, loser, "rollback-address"),
    /rollback fixture/,
  );
  assert.equal((await create(a, loser, "rollback-address")).status, "created");
  assert.equal(await first.getRepository("Site").count(), 6);
  assert.equal(await first.getRepository("HostnameClaim").count(), 6);
  assert.equal(await first.getRepository("SiteDraft").count(), 6);
  assert.equal(await first.getRepository("SiteActivity").count(), 6);
  const key = randomUUID();
  const replay = (database: typeof first, fingerprint: string) =>
    runSiteMutation(
      database,
      loser,
      key,
      fingerprint,
      (manager) =>
        create(
          new AllocateSite(
            new PostgresSiteAllocation(manager, ports, mandatory),
          ),
          loser,
          "once-only",
        ),
      (result) => result as Awaited<ReturnType<typeof create>>,
    );
  const sameKey = await Promise.all([
    replay(first, "a".repeat(64)),
    replay(second, "a".repeat(64)),
  ]);
  assert.equal(sameKey[0]?.status, "result");
  if (sameKey[0]?.status === "result")
    assert.equal(sameKey[0].result.status, "created");
  assert.deepEqual(sameKey[0], sameKey[1]);
  assert.deepEqual(await replay(second, "b".repeat(64)), {
    status: "conflict",
  });
  assert.equal(await first.getRepository("SiteDraft").count(), 7);
  console.log(
    "PASS: site address and last-slot races, eligibility and transaction rollback",
  );

  const customer = { accountId: winner, channel: "panel" } as const;
  const competingOwner = { accountId: loser, channel: "panel" } as const;
  const shared = addressRace.find((result) => result.status === "created");
  assert.ok(shared);
  const { siteId, draftId } = shared;
  const siteRepo = first.getRepository("Site");
  const claims = first.getRepository("HostnameClaim");
  const drafts = first.getRepository("SiteDraft");
  const enabled = (database: typeof first) =>
    new ChangeSiteAddress(
      new PostgresSiteAddress(
        database.manager,
        {
          lockEligibleOwner: lockVerifiedSiteOwner,
          addressChangeLimit: readSiteAddressChangeLimit,
          availableLabels: (labels) =>
            new PostgresSiteAllocation(
              database,
              ports,
              mandatory,
            ).availableLabels(labels),
        },
        mandatory,
      ),
    );
  const rename = (label: string) =>
    enabled(first).execute(customer, siteId, label);
  await siteRepo.update(siteId, {
    state: "online",
    description: "Retained content metadata",
  });
  await drafts.update(draftId, { revision: 4 });
  assert.equal(
    (await enabled(second).execute(competingOwner, siteId, "foreign-claim"))
      .status,
    "not-found",
  );
  assert.equal((await rename("panel")).status, "address-unavailable");
  assert.equal((await rename("new-address")).status, "changed");
  assert.equal(
    (await create(b, loser, "shared-address")).status,
    "address-unavailable",
  );
  assert.equal((await rename("shared-address")).status, "changed");
  assert.equal((await rename("third-address")).status, "changed");
  assert.equal((await rename("last-address")).status, "changed");
  assert.equal((await rename("fourth-address")).status, "change-limit");
  assert.equal((await rename("third-address")).status, "changed");
  const renamed = await siteRepo.findOneByOrFail({ id: siteId });
  assert.equal(renamed.state, "online");
  assert.equal(renamed.name, "shared-address");
  assert.equal(renamed.description, "Retained content metadata");
  assert.equal(renamed.linkGeneration, 5);
  assert.equal((await drafts.findOneByOrFail({ id: draftId })).revision, 4);
  await claims.update(
    { label: "last-address" },
    { expiresAt: new Date(Date.now() - 1) },
  );
  const reuse = await create(b, loser, "last-address");
  assert.equal(reuse.status, "created");
  assert.equal((await rename("last-address")).status, "change-limit");

  const trash = (database: typeof first) =>
    new PostgresSiteTrash(database.manager, {
      lockCapacity: lockSiteCapacity,
      lockEligibleOwner: lockVerifiedSiteOwner,
      discardDraftLease: discardSiteDraftLease,
      recordActivity: recordSiteActivity,
    });
  const trashed = await trash(first).change(customer, siteId, "trash");
  assert.equal(trashed.status, "trashed");
  assert.ok(
    trashed.status === "trashed" &&
      trashed.expiresAt.getTime() > Date.now() + 6 * 86_400_000,
  );
  assert.deepEqual(
    await trash(second).change(customer, siteId, "trash"),
    trashed,
  );
  assert.equal(
    (await create(b, loser, "third-address")).status,
    "address-unavailable",
  );
  const slot = await create(a, winner, "replacement");
  assert.equal(slot.status, "created");
  assert.equal(
    (await trash(first).change(customer, siteId, "restore")).status,
    "capacity",
  );
  assert.equal(
    (await trash(first).change(customer, slot.siteId, "trash")).status,
    "trashed",
  );
  const restoration = await Promise.all([
    trash(first).change(customer, siteId, "restore"),
    trash(second).change(customer, siteId, "restore"),
  ]);
  assert.deepEqual(restoration.map(({ status }) => status).sort(), [
    "not-restorable",
    "restored",
  ]);
  const restored = await siteRepo.findOneByOrFail({ id: siteId });
  assert.equal(restored.state, "offline");
  assert.equal(restored.linkGeneration, 6);
  assert.equal((await drafts.findOneByOrFail({ siteId })).id, draftId);
  assert.equal(
    (await trash(first).change(customer, siteId, "trash")).status,
    "trashed",
  );

  const purge = new PostgresSitePurge(second.manager, {
    lockEligibleOwner: lockVerifiedSiteOwner,
    recordPending: recordPendingSiteDeletion,
  });
  assert.equal(
    (
      await purge.confirm(
        { ...customer, channel: "mcp" },
        siteId,
        "third-address",
      )
    ).status,
    "not-found",
  );
  assert.equal(
    (await purge.confirm(customer, siteId, "THIRD-ADDRESS")).status,
    "confirmation-mismatch",
  );
  assert.equal(
    (await purge.confirm(customer, siteId, "third-address")).status,
    "deletion-pending",
  );
  assert.equal(
    (await trash(first).change(customer, siteId, "restore")).status,
    "not-found",
  );
  await siteRepo.update(slot.siteId, {
    trashExpiresAt: new Date(Date.now() - 1),
  });
  assert.equal(
    (await trash(first).change(customer, slot.siteId, "restore")).status,
    "not-restorable",
  );
  const directory = await mkdtemp(join(tmpdir(), "codomain-recovery-fixture-"));
  const fixtureMount = async () => undefined;
  try {
    await assert.rejects(
      sweepSiteDeletions(first, join(directory, "missing"), fixtureMount),
      { code: "ENOENT" },
    );
    assert.equal(await drafts.countBy({ siteId }), 1);
    assert.equal(await siteRepo.countBy({ state: "purging" }), 2);
    await Promise.all([
      sweepSiteDeletions(first, directory, fixtureMount),
      sweepSiteDeletions(second, directory, fixtureMount),
    ]);
    for (const id of [siteId, slot.siteId]) {
      const saved = JSON.parse(
        await readFile(join(directory, `site-${id}.json`), "utf8"),
      );
      assert.equal(saved.id, id);
      assert.equal(saved.kind, "site");
      assert.ok(
        (
          await first
            .getRepository("SiteDeletionLedger")
            .findOneByOrFail({ siteId: id })
        ).protectedAt,
      );
      assert.equal(await siteRepo.countBy({ id }), 0);
      assert.equal(await drafts.countBy({ siteId: id }), 0);
    }
    assert.equal(await claims.countBy({ label: "third-address" }), 0);
    assert.equal(
      await claims.countBy({ label: "last-address", siteId: reuse.siteId }),
      1,
    );
    assert.equal((await create(b, loser, "third-address")).status, "created");
  } finally {
    await rm(directory, { recursive: true });
  }
  console.log(
    "PASS: site rename, reversion, rolling limit, trash and restore race, retained draft, purge protection and expired trash",
  );
} finally {
  if (second.isInitialized) await second.destroy();
  await first.destroy();
}
