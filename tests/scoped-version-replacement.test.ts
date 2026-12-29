import { expect, it, vi } from "vitest";
import { replaceScopedVersionFiles } from "../modules/content/src/infrastructure/restore-version-files";
import { hasVersionDeletion } from "../modules/operations/src/infrastructure/version-deletion-ledger";
import {
  insertScopedRestoreVersion,
  readScopedRestoreVersion,
  replaceScopedRestoreVersion,
} from "../modules/publishing/src/infrastructure/restore-selected-version";

const target = { accountId: "owner", siteId: "site", snapshotId: "version" };
const files = [{ path: "page.html", sha256: "a".repeat(64), size: 11 }];
const version = {
  id: target.snapshotId,
  siteId: target.siteId,
  number: 2,
  description: "current",
  fingerprint: "old",
  settings: {},
  createdAt: new Date(),
  previewGeneration: 8,
  previewRevoked: false,
  trashExpiresAt: null,
};

function contentFixture() {
  const refs = {
    findBy: vi.fn().mockResolvedValue([target]),
    delete: vi.fn(),
    insert: vi.fn(),
  };
  const blobs = { findBy: vi.fn().mockResolvedValue([]), insert: vi.fn() };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "FileReference" ? refs : blobs,
  } as unknown as Parameters<typeof replaceScopedVersionFiles>[0];
  const storage = {
    installVerified: vi.fn(),
    hasVerified: vi.fn().mockResolvedValue(true),
  };
  return { manager, refs, blobs, storage };
}

it("binds staged blobs to the selected account and replaces only the selected snapshot references", async () => {
  const { manager, refs, blobs, storage } = contentFixture();
  await replaceScopedVersionFiles(manager, target, files, storage, "stage");
  const blob = blobs.insert.mock.calls[0]?.[0];
  expect(blob).toMatchObject({
    accountId: "owner",
    sha256: files[0]?.sha256,
    size: 11,
  });
  expect(storage.installVerified).toHaveBeenCalledExactlyOnceWith(
    "stage",
    "owner",
    files[0]?.sha256,
  );
  expect(refs.delete).toHaveBeenCalledExactlyOnceWith(target);
  expect(refs.insert).toHaveBeenCalledExactlyOnceWith([
    { ...target, path: "page.html", blobId: blob.id },
  ]);
});

it("unregisters replaced blobs that no other snapshot or upload uses", async () => {
  const { manager, refs, blobs, storage } = contentFixture();
  const discard = vi.fn();
  Object.assign(blobs, { delete: discard });
  refs.findBy
    .mockResolvedValueOnce([
      { ...target, blobId: "replaced" },
      { ...target, blobId: "shared" },
    ])
    .mockResolvedValueOnce([{ blobId: "shared" }]);
  await replaceScopedVersionFiles(manager, target, files, storage, "stage");
  expect(discard).toHaveBeenCalledOnce();
  expect(discard.mock.calls[0]?.[0]).toMatchObject({
    accountId: "owner",
    id: { value: ["replaced"] },
  });
});

it("leaves references in place on foreign ownership or a conflicting/unavailable blob", async () => {
  const { manager, refs, blobs, storage } = contentFixture();
  refs.findBy.mockResolvedValueOnce([{ ...target, siteId: "unrelated" }]);
  await expect(
    replaceScopedVersionFiles(manager, target, files, storage, "stage"),
  ).rejects.toThrow("conflicting file ownership");
  blobs.findBy.mockResolvedValueOnce([{ ...files[0], size: 0 }]);
  await expect(
    replaceScopedVersionFiles(manager, target, files, storage, "stage"),
  ).rejects.toThrow("owned blob");
  storage.hasVerified.mockResolvedValueOnce(false);
  await expect(
    replaceScopedVersionFiles(manager, target, files, storage, "stage"),
  ).rejects.toThrow("unavailable in verified storage");
  expect(refs.delete).not.toHaveBeenCalled();
});

it("excludes the preview token from backup reads and rotates only the selected version's link", async () => {
  const repository = {
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    findOne: vi.fn().mockResolvedValue(version),
  };
  const manager = { getRepository: () => repository } as unknown as Parameters<
    typeof replaceScopedRestoreVersion
  >[0];
  expect(
    await readScopedRestoreVersion(manager, target.siteId, target.snapshotId),
  ).toEqual(version);
  expect(repository.findOne.mock.calls[0]?.[0].select).not.toHaveProperty(
    "previewToken",
  );
  await replaceScopedRestoreVersion(manager, version, {
    ...version,
    description: "archived",
  });
  expect(repository.update).toHaveBeenCalledWith(
    {
      id: version.id,
      siteId: version.siteId,
      number: version.number,
      previewGeneration: 8,
    },
    {
      description: "archived",
      fingerprint: "old",
      settings: {},
      previewRevoked: true,
      previewGeneration: 9,
      previewToken: expect.stringMatching(/^[a-f0-9]{48}$/),
    },
  );
  await expect(
    replaceScopedRestoreVersion(manager, version, { ...version, number: 3 }),
  ).rejects.toThrow("cannot be replaced safely");
  repository.update.mockResolvedValueOnce({ affected: 0 });
  await expect(
    replaceScopedRestoreVersion(manager, version, version),
  ).rejects.toThrow("changed during replacement");
});

function absentVersionFixture(existing: object | null, lastVersionNumber = 7) {
  const versions = {
    findOne: vi.fn().mockResolvedValue(existing),
    insert: vi.fn(),
  };
  const publishing = {
    findOneBy: vi
      .fn()
      .mockResolvedValue({ siteId: target.siteId, lastVersionNumber }),
    upsert: vi.fn(),
  };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "SiteVersion" ? versions : publishing,
  } as unknown as Parameters<typeof insertScopedRestoreVersion>[0];
  return { manager, versions, publishing };
}

it("restores an absent version under its archived identity with a closed new preview link", async () => {
  const { manager, versions, publishing } = absentVersionFixture(null);
  await insertScopedRestoreVersion(manager, version);
  expect(versions.insert).toHaveBeenCalledExactlyOnceWith({
    ...version,
    previewToken: expect.stringMatching(/^[a-f0-9]{48}$/),
    previewGeneration: 9,
    previewRevoked: true,
  });
  expect(publishing.upsert).not.toHaveBeenCalled();
});

it("raises the allocation floor when the restored number is above it", async () => {
  const { manager, publishing } = absentVersionFixture(null, 1);
  await insertScopedRestoreVersion(manager, version);
  expect(publishing.upsert).toHaveBeenCalledWith(
    expect.objectContaining({ siteId: "site", lastVersionNumber: 2 }),
    ["siteId"],
  );
});

it("refuses an occupied number or identity and a trashed archived version", async () => {
  const { manager, versions } = absentVersionFixture({ id: "another" });
  await expect(insertScopedRestoreVersion(manager, version)).rejects.toThrow(
    "conflicts with an existing version",
  );
  expect(versions.findOne.mock.calls[0]?.[0].where).toEqual([
    { id: "version" },
    { siteId: "site", number: 2 },
  ]);
  const trashed = { ...version, trashExpiresAt: new Date() };
  await expect(
    insertScopedRestoreVersion(absentVersionFixture(null).manager, trashed),
  ).rejects.toThrow("cannot be restored safely");
  expect(versions.insert).not.toHaveBeenCalled();
});

it("finds a permanent version deletion before its independent record is protected", async () => {
  const existsBy = vi.fn().mockResolvedValue(true);
  const manager = {
    getRepository: () => ({ existsBy }),
  } as unknown as Parameters<typeof hasVersionDeletion>[0];
  expect(await hasVersionDeletion(manager, "version")).toBe(true);
  expect(existsBy).toHaveBeenCalledWith({ versionId: "version" });
});
