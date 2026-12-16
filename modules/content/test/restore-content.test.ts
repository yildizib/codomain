import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EntityManager } from "typeorm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrivateUploadFiles } from "../src/infrastructure/private-upload-files";
import {
  removeUnreferencedRestoredFiles,
  verifyRestoredContent,
} from "../src/infrastructure/restore-content";

const accountId = "70b86131-6ff2-48e0-99d9-3ebc358143ef";
const content = "retained fixture";
const sha256 = createHash("sha256").update(content).digest("hex");
const orphan = "a".repeat(64);
let root: string;
let folder: string;
let files: PrivateUploadFiles;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "codomain-restore-content-"));
  folder = join(root, "verified", accountId);
  await mkdir(folder, { recursive: true });
  files = new PrivateUploadFiles(root);
});
afterEach(async () => rm(root, { recursive: true, force: true }));

function fixture() {
  const reference = {
    accountId,
    siteId: "site",
    snapshotId: "snapshot",
    blobId: "retained",
  };
  const references = {
    find: vi
      .fn()
      .mockResolvedValue([reference, { ...reference, path: "other.html" }]),
  };
  const blobs = {
    find: vi.fn().mockResolvedValue([
      { id: "retained", accountId, sha256, size: content.length },
      { id: "unreferenced", accountId, sha256: orphan, size: 1 },
    ]),
    delete: vi.fn(),
  };
  const deleteAll = vi.fn();
  const getRepository = ({ options }: { options: { name: string } }) =>
    options.name === "FileReference" ? references : blobs;
  const manager = { getRepository, deleteAll } as unknown as EntityManager;
  return { manager, reference, references, blobs, deleteAll };
}

it("checks every retained blob, validates shared snapshots once, and removes only unreferenced data", async () => {
  const { manager, reference, blobs, deleteAll } = fixture();
  await writeFile(join(folder, sha256), content);
  await writeFile(join(folder, orphan), "orphan");
  const assertSnapshot = vi.fn();
  const retained = await verifyRestoredContent(manager, files, assertSnapshot);

  expect(assertSnapshot).toHaveBeenCalledExactlyOnceWith(reference);
  expect(blobs.delete).toHaveBeenCalledOnce();
  expect(deleteAll.mock.calls.map(([entity]) => entity.options.name)).toEqual([
    "UploadSession",
    "DraftLease",
  ]);
  await removeUnreferencedRestoredFiles(files, retained);
  expect(await files.verifiedHashes(accountId)).toEqual([sha256]);
});

it("fails on missing or modified files before dropping database state", async () => {
  const { manager, blobs, deleteAll } = fixture();
  await expect(verifyRestoredContent(manager, files, vi.fn())).rejects.toThrow(
    "missing",
  );
  await writeFile(join(folder, sha256), "x".repeat(content.length));
  await expect(verifyRestoredContent(manager, files, vi.fn())).rejects.toThrow(
    "digest",
  );
  expect(blobs.delete).not.toHaveBeenCalled();
  expect(deleteAll).not.toHaveBeenCalled();
});

it("refuses ambiguous storage entries or references that cross ownership", async () => {
  const { manager, references, reference, deleteAll } = fixture();
  await symlink("elsewhere", join(folder, sha256));
  await expect(verifyRestoredContent(manager, files, vi.fn())).rejects.toThrow(
    "Unexpected entry",
  );
  await rm(join(folder, sha256));
  await mkdir(join(root, "verified", "unexpected"));
  await expect(verifyRestoredContent(manager, files, vi.fn())).rejects.toThrow(
    "Unexpected account directory",
  );
  await rm(join(root, "verified", "unexpected"), { recursive: true });
  references.find.mockResolvedValue([
    { ...reference, accountId: "a different owner" },
  ]);
  await expect(verifyRestoredContent(manager, files, vi.fn())).rejects.toThrow(
    "for its owner",
  );
  expect(deleteAll).not.toHaveBeenCalled();
});
