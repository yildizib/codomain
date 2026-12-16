import { beforeEach, expect, it, vi } from "vitest";
import { reconcileRestoredVersionDeletions } from "../apps/worker/src/restore-version-deletions";

const { releaseSnapshotFiles } = vi.hoisted(() => ({
  releaseSnapshotFiles: vi.fn(),
}));
vi.mock("../modules/content/dist/composition.js", () => ({
  releaseSnapshotFiles,
}));

const accountId = "70b86131-6ff2-48e0-99d9-3ebc358143ef";
const siteId = "87086131-6ff2-48e0-99d9-3ebc358143ef";
const versionId = "97086131-6ff2-48e0-99d9-3ebc358143ef";
const record = {
  name: `version-${versionId}.json`,
  data: { kind: "version", accountId, siteId, versionId, versionNumber: 5 },
};

function fixture() {
  const sites = {
    findOneBy: vi.fn().mockResolvedValue({ accountId }),
    update: vi.fn(),
  };
  const versions = {
    findOneBy: vi.fn().mockResolvedValue({ siteId, number: 5 }),
    delete: vi.fn(),
  };
  const publication = {
    findOneBy: vi.fn().mockResolvedValue({
      siteId,
      liveVersionId: versionId,
      lastVersionNumber: 9,
      versionLimit: 10,
      appliedVersionLimit: 10,
    }),
    upsert: vi.fn(),
  };
  const repositories: Record<string, unknown> = {
    Site: sites,
    SiteVersion: versions,
    PublishingSite: publication,
  };
  const getRepository = vi.fn(
    ({ options }: { options: { name: string } }) => repositories[options.name],
  );
  const manager = { getRepository } as unknown as Parameters<
    typeof reconcileRestoredVersionDeletions
  >[0];
  return { sites, versions, publication, manager };
}

beforeEach(() => vi.clearAllMocks());

it("removes the restored version and its references, unpublishes it, and keeps the higher version counter", async () => {
  const { manager, sites, versions, publication } = fixture();
  await reconcileRestoredVersionDeletions(manager, [record]);
  expect(publication.upsert).toHaveBeenCalledExactlyOnceWith(
    {
      siteId,
      liveVersionId: null,
      lastVersionNumber: 9,
      versionLimit: 10,
      appliedVersionLimit: 10,
    },
    ["siteId"],
  );
  expect(versions.delete).toHaveBeenCalledExactlyOnceWith({
    id: versionId,
    siteId,
  });
  expect(sites.update).toHaveBeenCalledExactlyOnceWith(
    { id: siteId, accountId, state: "online" },
    { state: "offline" },
  );
  expect(releaseSnapshotFiles).toHaveBeenCalledExactlyOnceWith(
    manager,
    { accountId, siteId },
    [versionId],
  );
});

it("reserves the deleted version number even if the older backup has no row for that version", async () => {
  const { manager, sites, versions, publication } = fixture();
  versions.findOneBy.mockResolvedValue(null);
  publication.findOneBy.mockResolvedValue({
    siteId,
    liveVersionId: null,
    lastVersionNumber: 3,
  });
  await reconcileRestoredVersionDeletions(manager, [record]);
  expect(publication.upsert).toHaveBeenCalledWith(
    { siteId, liveVersionId: null, lastVersionNumber: 5 },
    ["siteId"],
  );
  expect(sites.update).not.toHaveBeenCalled();
});

it("rejects mismatched ownership or version evidence before deleting any records", async () => {
  const { manager, sites, versions } = fixture();
  sites.findOneBy.mockResolvedValueOnce({ accountId: siteId });
  await expect(
    reconcileRestoredVersionDeletions(manager, [record]),
  ).rejects.toThrow("inconsistent ownership");
  versions.findOneBy.mockResolvedValueOnce({ siteId, number: 4 });
  await expect(
    reconcileRestoredVersionDeletions(manager, [record]),
  ).rejects.toThrow("does not match");
  await expect(
    reconcileRestoredVersionDeletions(manager, [
      { ...record, name: "wrong.json" },
    ]),
  ).rejects.toThrow("Invalid protected");
  expect(versions.delete).not.toHaveBeenCalled();
});
