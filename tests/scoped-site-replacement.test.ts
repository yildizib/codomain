import { beforeEach, expect, it, vi } from "vitest";
import { replaceScopedSiteContent } from "../modules/content/src/infrastructure/restore-site-content";
import { hasSiteDeletion } from "../modules/operations/src/infrastructure/site-deletion-ledger";
import {
  readScopedRestoreVersions,
  replaceScopedRestoreVersions,
} from "../modules/publishing/src/infrastructure/restore-site-versions";
import {
  readScopedRestoreSite,
  replaceScopedRestoreSites,
} from "../modules/sites/src/infrastructure/restore-site";

type Manager = Parameters<typeof replaceScopedRestoreSites>[0];
type Repository = Record<string, ReturnType<typeof vi.fn>>;
const now = new Date("2026-06-01T12:00:00.000Z");
const later = new Date("2026-06-01T13:00:00.000Z");
const repository = (): Repository => ({
  find: vi.fn().mockResolvedValue([]),
  findBy: vi.fn().mockResolvedValue([]),
  findOne: vi.fn().mockResolvedValue(null),
  findOneBy: vi.fn().mockResolvedValue(null),
  existsBy: vi.fn().mockResolvedValue(false),
  insert: vi.fn(),
  update: vi.fn().mockResolvedValue({ affected: 1 }),
  upsert: vi.fn(),
  delete: vi.fn(),
});
let tables: Record<string, Repository>;
const table = (name: string) => (tables[name] ??= repository());
const manager = {
  getRepository: ({ options }: { options: { name: string } }) =>
    table(options.name),
} as unknown as Manager;
beforeEach(() => {
  tables = {};
});

const archivedSite = {
  id: "site",
  accountId: "owner",
  name: "Archived",
  nameKey: "archived",
  description: "archived text",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  state: "online" as const,
  trashExpiresAt: null,
  linkGeneration: 2,
  liveIndexing: false,
  suspendedAt: null,
  suspensionEndsAt: null,
  suspensionCleanupPending: false,
  administratorDeletionDueAt: null,
  onlineBeforeOwnerDeletion: false,
  label: "archived",
};
const currentSite = {
  ...archivedSite,
  name: "Current",
  nameKey: "current",
  linkGeneration: 9,
  suspendedAt: now,
};
const heldBy = (siteId: string, label: string) => ({
  label,
  siteId,
  reserved: false,
  formerSiteId: null,
  expiresAt: null,
});
const seed = (rows: object[], claims: object[]) => {
  tables = {};
  table("Site").find!.mockResolvedValue(rows);
  table("HostnameClaim").find!.mockResolvedValue(claims);
};
const replace = (
  archived: Parameters<typeof replaceScopedRestoreSites>[2] = [archivedSite],
  removed: string[] = [],
) => replaceScopedRestoreSites(manager, "owner", archived, removed, now);
const released = {
  siteId: null,
  formerSiteId: "site",
  expiresAt: new Date("2026-06-01T14:00:00.000Z"),
};

it("replaces site settings and address without touching current restrictions", async () => {
  seed([currentSite], [heldBy("site", "current")]);
  expect(await replace()).toBe(0);
  expect(table("Site").update).toHaveBeenCalledExactlyOnceWith("site", {
    name: "Archived",
    nameKey: "archived",
    description: "archived text",
    state: "online",
    trashExpiresAt: null,
    liveIndexing: false,
    linkGeneration: 10,
  });
  expect(table("HostnameClaim").update).toHaveBeenCalledExactlyOnceWith(
    { label: "current", siteId: "site" },
    released,
  );
  expect(table("HostnameClaim").insert).toHaveBeenCalledExactlyOnceWith({
    label: "archived",
    siteId: "site",
  });
  expect(table("SiteAddressChange").insert).toHaveBeenCalledWith(
    expect.objectContaining({
      siteId: "site",
      fromLabel: "current",
      toLabel: "archived",
      reversion: true,
    }),
  );
});

it("keeps an unchanged address and reclaims the site's own or an expired former address", async () => {
  seed([currentSite], [heldBy("site", "archived")]);
  await replace();
  expect(table("HostnameClaim").update).not.toHaveBeenCalled();
  expect(table("SiteAddressChange").insert).not.toHaveBeenCalled();

  for (const former of [
    { formerSiteId: "site", expiresAt: later },
    { formerSiteId: "another", expiresAt: now },
    { formerSiteId: null, expiresAt: null },
  ]) {
    seed(
      [currentSite],
      [
        heldBy("site", "current"),
        { label: "archived", siteId: null, reserved: false, ...former },
      ],
    );
    await replace();
    expect(table("HostnameClaim").update).toHaveBeenLastCalledWith(
      { label: "archived", siteId: expect.anything() },
      { siteId: "site", formerSiteId: null, expiresAt: null },
    );
    expect(table("HostnameClaim").insert).not.toHaveBeenCalled();
  }
});

it("rejects an occupied, reserved or held address and name before any write", async () => {
  const free = { siteId: null, reserved: false, formerSiteId: null };
  for (const claim of [
    { ...free, siteId: "another", expiresAt: null },
    { ...free, reserved: true, expiresAt: null },
    { ...free, formerSiteId: "another", expiresAt: later },
  ]) {
    seed(
      [currentSite],
      [heldBy("site", "current"), { label: "archived", ...claim }],
    );
    await expect(replace()).rejects.toThrow("address is not available");
    expect(table("Site").update).not.toHaveBeenCalled();
    expect(table("HostnameClaim").update).not.toHaveBeenCalled();
  }
  table("Site").existsBy!.mockResolvedValue(true);
  await expect(replace()).rejects.toThrow("name is used");
  expect(table("Site").update).not.toHaveBeenCalled();
});

it("inserts an absent site and refuses foreign or purging sites", async () => {
  expect(await replace()).toBe(1);
  const { label, ...row } = archivedSite;
  expect(table("Site").insert).toHaveBeenCalledExactlyOnceWith({
    ...row,
    linkGeneration: 3,
  });
  expect(table("HostnameClaim").insert).toHaveBeenCalledWith({
    label,
    siteId: "site",
  });
  expect(table("SiteAddressChange").insert).not.toHaveBeenCalled();

  for (const change of [{ accountId: "another" }, { state: "purging" }]) {
    seed([{ ...currentSite, ...change }], []);
    await expect(replace()).rejects.toThrow("cannot be replaced");
    await expect(
      replace([{ ...archivedSite, ...change } as typeof archivedSite]),
    ).rejects.toThrow("cannot be replaced");
    expect(table("Site").update).not.toHaveBeenCalled();
  }
});

it("returns a trashed site to trash with a fresh window and reports its freed slot", async () => {
  seed([currentSite], [heldBy("site", "archived")]);
  const trashed = {
    ...archivedSite,
    state: "trash" as const,
    trashExpiresAt: new Date("2026-02-01T00:00:00.000Z"),
  };
  const fresh = {
    state: "trash",
    trashExpiresAt: new Date("2026-06-08T12:00:00.000Z"),
  };
  expect(await replace([trashed])).toBe(-1);
  expect(table("Site").update).toHaveBeenCalledWith(
    "site",
    expect.objectContaining(fresh),
  );
  seed([], []);
  expect(await replace([trashed])).toBe(0);
  expect(table("Site").insert).toHaveBeenCalledWith(
    expect.objectContaining(fresh),
  );
  seed([{ ...currentSite, state: "trash" }], [heldBy("site", "archived")]);
  expect(await replace()).toBe(1);
});

it("exchanges names and addresses between sites of the same account", async () => {
  const other = { ...archivedSite, id: "other", name: "O", nameKey: "current" };
  seed(
    [currentSite, { ...currentSite, id: "other", nameKey: "archived" }],
    [heldBy("site", "current"), heldBy("other", "archived")],
  );
  expect(await replace([archivedSite, { ...other, label: "current" }])).toBe(0);
  // Both names leave their unique keys before either site takes the other's.
  expect(
    table("Site")
      .update!.mock.calls.slice(0, 2)
      .map(([, change]) => change),
  ).toEqual([{ nameKey: "restore:site" }, { nameKey: "restore:other" }]);
  expect(table("HostnameClaim").update!.mock.calls).toEqual([
    [{ label: "current", siteId: "site" }, released],
    [
      { label: "archived", siteId: "other" },
      { ...released, formerSiteId: "other" },
    ],
    [
      { label: "archived", siteId: expect.anything() },
      { siteId: "site", formerSiteId: null, expiresAt: null },
    ],
    [
      { label: "current", siteId: expect.anything() },
      { siteId: "other", formerSiteId: null, expiresAt: null },
    ],
  ]);
});

it("removes a site absent from the archive and holds its address", async () => {
  seed([{ ...currentSite, id: "newer" }], [heldBy("newer", "newest")]);
  expect(await replace([], ["newer"])).toBe(-1);
  expect(table("HostnameClaim").update).toHaveBeenCalledExactlyOnceWith(
    { label: "newest", siteId: "newer" },
    { ...released, formerSiteId: "newer" },
  );
  expect(table("SiteAddressChange").delete).toHaveBeenCalledOnce();
  expect(table("Site").delete).toHaveBeenCalledOnce();
  expect(
    table("HostnameClaim").update!.mock.invocationCallOrder[0],
  ).toBeLessThan(table("Site").delete!.mock.invocationCallOrder[0]!);
  seed([], []);
  expect(await replace([], [])).toBe(0);
  expect(table("Site").find).not.toHaveBeenCalled();
});

it("reads a site with its address only for the selected owner", async () => {
  expect(await readScopedRestoreSite(manager, "owner", "site")).toBeNull();
  expect(table("Site").findOneBy).toHaveBeenCalledWith({
    id: "site",
    accountId: "owner",
  });
  const { label, ...row } = archivedSite;
  table("Site").findOneBy!.mockResolvedValue(row);
  await expect(readScopedRestoreSite(manager, "owner", "site")).rejects.toThrow(
    "no address",
  );
  table("HostnameClaim").findOneBy!.mockResolvedValue({ label });
  expect(await readScopedRestoreSite(manager, "owner", "site")).toEqual(
    archivedSite,
  );
});

const version = {
  id: "v1",
  siteId: "site",
  number: 1,
  description: "",
  fingerprint: "f",
  settings: {},
  createdAt: now,
  previewGeneration: 4,
  previewRevoked: false,
  trashExpiresAt: null,
};
const publishing = {
  siteId: "site",
  lastVersionNumber: 3,
  versionLimit: 5,
  appliedVersionLimit: 5,
  liveVersionId: "v1",
};
const seo = () => {
  const execute = vi.fn();
  const chain = {
    insert: () => chain,
    values: vi.fn(() => chain),
    orIgnore: () => chain,
    execute,
  };
  table("SeoReport").createQueryBuilder = vi.fn(() => chain);
  return chain.values;
};

it("replaces versions and live selection while keeping the floor, limits and closed links", async () => {
  const scheduled = seo();
  table("PublishingSite").findOneBy!.mockResolvedValue({
    ...publishing,
    lastVersionNumber: 12,
    versionLimit: 20,
    appliedVersionLimit: 18,
    liveVersionId: "v12",
  });
  const trashed = {
    ...version,
    id: "v2",
    number: 2,
    trashExpiresAt: new Date("2026-02-01T00:00:00.000Z"),
  };
  await replaceScopedRestoreVersions(
    manager,
    "site",
    { publishing, versions: [version, trashed] },
    now,
  );
  expect(table("SiteVersion").delete).toHaveBeenCalledExactlyOnceWith({
    siteId: "site",
  });
  const inserted = table("SiteVersion").insert!.mock.calls[0]?.[0];
  expect(inserted).toEqual([
    {
      ...version,
      previewToken: expect.stringMatching(/^[a-f0-9]{48}$/),
      previewGeneration: 5,
      previewRevoked: true,
    },
    {
      ...trashed,
      previewToken: expect.stringMatching(/^[a-f0-9]{48}$/),
      previewGeneration: 5,
      previewRevoked: true,
      trashExpiresAt: new Date("2026-06-08T12:00:00.000Z"),
    },
  ]);
  expect(inserted[0].previewToken).not.toBe(inserted[1].previewToken);
  expect(table("PublishingSite").upsert).toHaveBeenCalledExactlyOnceWith(
    {
      siteId: "site",
      lastVersionNumber: 12,
      versionLimit: 20,
      appliedVersionLimit: 18,
      liveVersionId: "v1",
    },
    ["siteId"],
  );
  expect(scheduled).toHaveBeenCalledTimes(2);
});

it("uses archived limits for an absent site and never sets a floor below its versions", async () => {
  seo();
  await replaceScopedRestoreVersions(
    manager,
    "site",
    { publishing, versions: [{ ...version, number: 8 }] },
    now,
  );
  expect(table("PublishingSite").upsert).toHaveBeenCalledWith(
    { ...publishing, lastVersionNumber: 8 },
    ["siteId"],
  );
});

it("continues after the highest number a removed site ever used", async () => {
  seo();
  table("RetiredSite").findOneBy!.mockResolvedValue({
    siteId: "site",
    accountId: "owner",
    lastVersionNumber: 10,
  });
  await replaceScopedRestoreVersions(
    manager,
    "site",
    { publishing, versions: [version] },
    now,
  );
  expect(table("PublishingSite").upsert).toHaveBeenCalledWith(
    { ...publishing, lastVersionNumber: 10 },
    ["siteId"],
  );
  expect(table("RetiredSite").delete).toHaveBeenCalledExactlyOnceWith({
    siteId: "site",
  });
});

it("refuses foreign versions and an unavailable live selection before deleting", async () => {
  const replace = (versions: (typeof version)[]) =>
    replaceScopedRestoreVersions(
      manager,
      "site",
      { publishing, versions },
      now,
    );
  await expect(replace([{ ...version, siteId: "x" }])).rejects.toThrow(
    "another site",
  );
  await expect(replace([])).rejects.toThrow("live version");
  table("SiteVersion").existsBy!.mockResolvedValue(true);
  await expect(replace([version])).rejects.toThrow("another site");
  expect(table("SiteVersion").delete).not.toHaveBeenCalled();
});

it("reads every version of the site without its preview token", async () => {
  await readScopedRestoreVersions(manager, "site");
  const query = table("SiteVersion").find!.mock.calls[0]?.[0];
  expect(query.where).toEqual({ siteId: "site" });
  expect(query.select).toMatchObject({ id: true, fingerprint: true });
  expect(query.select).not.toHaveProperty("previewToken");
});

it("replaces the draft under a new ID, closes work on it and rebuilds all file references", async () => {
  const sha256 = "a".repeat(64);
  const files = [{ path: "index.html", sha256, size: 4 }];
  const storage = {
    installVerified: vi.fn(),
    hasVerified: vi.fn().mockResolvedValue(true),
  };
  table("SiteDraft").findOne!.mockResolvedValue({ id: "old-draft" });
  table("FileReference").find!.mockResolvedValue([
    { snapshotId: "old-draft", path: "x", accountId: "owner" },
    { snapshotId: "current-only", path: "x", accountId: "owner" },
  ]);
  const draftId = await replaceScopedSiteContent(
    manager,
    { accountId: "owner", siteId: "site" },
    {
      draft: { settings: { spa: true }, files },
      versions: [{ snapshotId: "v1", files }],
    },
    storage,
    "stage",
    now,
  );
  expect(table("DraftLease").delete).toHaveBeenCalledWith({
    draftId: "old-draft",
  });
  expect(table("UploadSession").delete).toHaveBeenCalledWith({
    draftId: "old-draft",
  });
  expect(table("SiteDraft").delete).toHaveBeenCalledWith({ siteId: "site" });
  expect(draftId).not.toBe("old-draft");
  expect(table("SiteDraft").insert).toHaveBeenCalledExactlyOnceWith({
    id: draftId,
    siteId: "site",
    revision: 0,
    createdAt: now,
    settings: { spa: true },
  });
  expect(
    table("FileReference").insert!.mock.calls.flatMap(([rows]) =>
      rows.map(({ snapshotId }: { snapshotId: string }) => snapshotId),
    ),
  ).toEqual(["v1", draftId]);
});

it("finds a permanent site deletion before its independent record is protected", async () => {
  table("SiteDeletionLedger").existsBy!.mockResolvedValue(true);
  expect(await hasSiteDeletion(manager, "site")).toBe(true);
  expect(table("SiteDeletionLedger").existsBy).toHaveBeenCalledWith({
    siteId: "site",
  });
});
