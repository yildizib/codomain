import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readRetainedStorageUsage } from "@codomain/content/composition";
import { readSiteVersionHeads } from "@codomain/publishing/composition";
import {
  listOwnedSites,
  readSiteLinkGenerations,
} from "@codomain/sites/composition";
import {
  readSiteTrafficMonths,
  readStorageLimits,
} from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const owner = randomUUID();
  const stranger = randomUUID();
  const emptyOwner = randomUUID();
  for (const id of [owner, stranger, emptyOwner])
    await database.getRepository("PasswordAccount").insert({
      id,
      email: `${id}@example.test`,
      language: "en",
      termsVersion: "fixture",
      privacyVersion: "fixture",
      acceptedAt: now,
      verifiedAt: now,
      sessionVersion: 0,
      loginOtpEnabled: false,
    });

  const site = async (
    accountId: string,
    state: "online" | "offline" | "trash",
    linkGeneration: number,
  ) => {
    const id = randomUUID();
    await database.getRepository("Site").insert({
      id,
      accountId,
      name: id,
      nameKey: id,
      state,
      createdAt: now,
      linkGeneration,
      trashExpiresAt: state === "trash" ? new Date(now.getTime() + 1e6) : null,
    });
    await database.getRepository("HostnameClaim").insert({
      label: `c${id.replaceAll("-", "").slice(0, 12)}`,
      siteId: id,
      reserved: false,
    });
    return id;
  };
  const version = (
    siteId: string,
    number: number,
    override: {
      previewGeneration?: number;
      previewRevoked?: boolean;
      trashExpiresAt?: Date | null;
    } = {},
  ) => ({
    id: randomUUID(),
    siteId,
    number,
    description: "Fixture",
    fingerprint: randomUUID().replaceAll("-", "").repeat(2),
    settings: {},
    createdAt: now,
    previewToken: randomUUID().replaceAll("-", "").repeat(2).slice(0, 48),
    previewGeneration: 1,
    previewRevoked: false,
    trashExpiresAt: null,
    ...override,
  });

  const online = await site(owner, "online", 1);
  const offline = await site(owner, "offline", 0);
  const trashed = await site(owner, "trash", 1);
  const foreign = await site(stranger, "online", 0);
  const onlineVersions = [
    version(online, 1, { previewRevoked: true }),
    version(online, 2, { previewRevoked: true }),
    version(online, 3),
    version(online, 4, { trashExpiresAt: new Date(now.getTime() + 1e6) }),
    version(online, 5, { previewGeneration: 0 }),
    version(online, 6),
  ];
  const offlineVersions = [version(offline, 1, { previewRevoked: true })];
  const trashedVersions = [version(trashed, 1)];
  const foreignVersions = [version(foreign, 9, { previewGeneration: 0 })];
  await database
    .getRepository("SiteVersion")
    .insert([
      ...onlineVersions,
      ...offlineVersions,
      ...trashedVersions,
      ...foreignVersions,
    ]);
  const publishing = database.getRepository("PublishingSite");
  await publishing.insert([
    {
      siteId: online,
      lastVersionNumber: 6,
      versionLimit: 50,
      appliedVersionLimit: 50,
      liveVersionId: onlineVersions[1]?.id,
    },
    {
      siteId: foreign,
      lastVersionNumber: 9,
      versionLimit: 50,
      appliedVersionLimit: 50,
      liveVersionId: foreignVersions[0]?.id,
    },
  ]);

  const owned = await listOwnedSites(database.manager, owner);
  const generations = await readSiteLinkGenerations(database.manager, owner);
  assert.deepEqual(
    new Map([...generations].sort()),
    new Map(
      [
        [online, 1],
        [offline, 0],
      ].sort() as [string, number][],
    ),
  );
  assert.equal(owned.length, 3);
  const served = owned.flatMap(({ id }) => {
    const generation = generations.get(id);
    return generation === undefined ? [] : [{ id, generation }];
  });
  const heads = await readSiteVersionHeads(database.manager, served);
  assert.deepEqual(heads.get(online), { live: 2, preview: 6 });
  assert.deepEqual(heads.get(offline), { live: null, preview: null });
  assert.equal(heads.has(trashed), false);
  assert.equal(heads.has(foreign), false);
  assert.deepEqual(await readSiteVersionHeads(database.manager, []), new Map());
  assert.deepEqual(
    (await readSiteLinkGenerations(database.manager, emptyOwner)).size,
    0,
  );

  // Revoking the newest active preview or trashing it exposes the next one.
  const newest = onlineVersions[5];
  assert.ok(newest);
  await database
    .getRepository("SiteVersion")
    .update({ id: newest.id }, { previewRevoked: true });
  assert.equal(
    (
      await readSiteVersionHeads(database.manager, [
        { id: online, generation: 1 },
      ])
    ).get(online)?.preview,
    3,
  );
  // A new link generation expires every older preview.
  assert.equal(
    (
      await readSiteVersionHeads(database.manager, [
        { id: online, generation: 2 },
      ])
    ).get(online)?.preview,
    null,
  );

  // Storage: identical content shares one blob per account and is charged once.
  const sha = "a".repeat(64);
  const blobs = database.getRepository("VerifiedBlob");
  const shared = randomUUID();
  const unique = randomUUID();
  await blobs.insert([
    { id: shared, accountId: owner, sha256: sha, size: 100 },
    { id: unique, accountId: owner, sha256: "b".repeat(64), size: 50 },
    { id: randomUUID(), accountId: stranger, sha256: sha, size: 7000 },
  ]);
  const references = database.getRepository("FileReference");
  await references.insert([
    ...[online, offline].flatMap((siteId) =>
      [randomUUID(), randomUUID()].map((snapshotId) => ({
        siteId,
        accountId: owner,
        snapshotId,
        path: "index.html",
        blobId: shared,
      })),
    ),
    {
      siteId: online,
      accountId: owner,
      snapshotId: randomUUID(),
      path: "about.html",
      blobId: unique,
    },
  ]);
  assert.equal(
    await readRetainedStorageUsage(database.manager, owner, null),
    150,
  );
  assert.equal(
    await readRetainedStorageUsage(database.manager, emptyOwner, null),
    0,
  );
  assert.equal(
    (await readStorageLimits(database.manager, emptyOwner, null)).accountBytes,
    1_000_000_000,
  );
  await database
    .getRepository("StorageLimit")
    .insert({ scope: "account", ownerId: owner, bytes: 120 });
  const limits = await readStorageLimits(database.manager, owner, null);
  assert.equal(limits.accountBytes, 120);
  assert.ok(
    (await readRetainedStorageUsage(database.manager, owner, null)) >
      limits.accountBytes,
  );

  // Traffic: current month use with the site limit and current-month top-up.
  await database.getRepository("TrafficMonth").insert([
    {
      scope: "site",
      ownerId: online,
      month,
      confirmedBytes: "7",
      topUpBytes: "3",
    },
    { scope: "site", ownerId: foreign, month, confirmedBytes: "99" },
    {
      scope: "site",
      ownerId: offline,
      month: "2000-01",
      confirmedBytes: "55",
    },
  ]);
  await database.getRepository("TrafficPolicy").insert({
    scope: "site",
    ownerId: online,
    month: "2000-01",
    model: null,
    siteLimit: "100",
    poolLimit: null,
  });
  const traffic = await readSiteTrafficMonths(
    database.manager,
    owner,
    [online, offline],
    now,
  );
  assert.deepEqual(traffic.get(online), {
    month,
    usedBytes: "7",
    limitBytes: "103",
  });
  assert.deepEqual(traffic.get(offline), {
    month,
    usedBytes: "0",
    limitBytes: "10000000000",
  });
  assert.equal(traffic.has(foreign), false);
  console.log(
    "PASS: customer data reads storage use, live and active preview versions and monthly traffic with ownership isolation",
  );
} finally {
  await database.destroy();
}
