import { expect, it, vi } from "vitest";
import { replaceScopedVersionFiles } from "../modules/content/src/infrastructure/restore-version-files";
import {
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
