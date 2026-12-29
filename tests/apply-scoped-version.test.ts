import { beforeEach, expect, it, vi } from "vitest";
import { applyScopedVersion } from "../apps/worker/src/apply-scoped-version";

const f = vi.hoisted(() => ({
  readExportSnapshotFiles: vi.fn(),
  replaceScopedVersionFiles: vi.fn(),
  readScopedRestoreVersion: vi.fn(),
  replaceScopedRestoreVersion: vi.fn(),
  insertScopedRestoreVersion: vi.fn(),
  scheduleSeoReport: vi.fn(),
  hasVersionDeletion: vi.fn(),
  readPublishingSite: vi.fn(),
  lockActiveAdmin: vi.fn(),
  lockSiteOwnerAccess: vi.fn(),
  lockOwnedActiveSite: vi.fn(),
  lockSiteCapacity: vi.fn(),
  captureScopedRestoreBackup: vi.fn(),
  consumeScopedRestoreAuthorization: vi.fn(),
  claimScopedRestoreAuthorization: vi.fn(),
  recordAdminAudit: vi.fn(),
  previewScopedRestore: vi.fn(),
}));
vi.mock("../modules/content/dist/composition.js", () => f);
vi.mock("../modules/publishing/dist/composition.js", () => f);
vi.mock("../modules/identity/dist/composition.js", () => f);
vi.mock("../modules/sites/dist/composition.js", () => f);
vi.mock("../modules/usage/dist/composition.js", () => f);
vi.mock("../modules/operations/dist/composition.js", () => f);
vi.mock("../apps/worker/src/scoped-restore-preview", async (original) => ({
  ...(await original<
    typeof import("../apps/worker/src/scoped-restore-preview")
  >()),
  previewScopedRestore: f.previewScopedRestore,
}));

type Input = Parameters<typeof applyScopedVersion>[0];
type Manager = Input["current"]["manager"];
const active = {} as Manager;
const archived = {} as Manager;
const currentTransaction = vi.fn();
const archiveTransaction = vi.fn();
const currentFiles = {
  stage: vi.fn(),
  discardStaged: vi.fn(),
  streamVerified: vi.fn(),
  verifiedHashes: vi.fn(),
};
const archiveFiles = { streamVerified: vi.fn() };
const evidence = {
  point: "point",
  manifestSha256: "manifest",
  ledgerSha256: "ledger",
};
const target = {
  scope: "version",
  accountId: "owner",
  siteId: "site",
  versionId: "version",
} as const;
const actor = { adminId: "admin", version: 3, sessionDigest: "session" };
const command = {
  kind: "scoped-restore",
  target,
  backupManifestSha256: evidence.manifestSha256,
  previewSha256: "reviewed",
  reason: "Fixture recovery",
} as const;
const before = { id: target.versionId, number: 4, description: "current" };
const after = { ...before, description: "archived" };
const currentManifest = [{ path: "old.txt", sha256: "current", size: 3 }];
const archivedManifest = [{ path: "index.html", sha256: "restored", size: 10 }];
const backup = { id: "backup", sha256: "proof" };
const verifyBoundary = vi.fn();
const apply = (changes: Partial<Input> = {}) =>
  applyScopedVersion({
    current: { transaction: currentTransaction } as unknown as Input["current"],
    archived: {
      transaction: archiveTransaction,
    } as unknown as Input["archived"],
    actor,
    authorizationId: "approval",
    requestId: "request",
    command,
    evidence,
    currentFiles: currentFiles as unknown as Input["currentFiles"],
    archivedFiles: archiveFiles as unknown as Input["archivedFiles"],
    backupDirectory: "/backup",
    verifyBoundary,
    ...changes,
  });

beforeEach(() => {
  vi.resetAllMocks();
  currentTransaction.mockImplementation(async (_level, operation) =>
    operation(active),
  );
  archiveTransaction.mockImplementation(async (_level, operation) =>
    operation(archived),
  );
  f.lockActiveAdmin.mockResolvedValue(actor);
  f.hasVersionDeletion.mockResolvedValue(false);
  f.lockSiteOwnerAccess.mockResolvedValue("available");
  f.lockSiteCapacity.mockResolvedValue({});
  f.lockOwnedActiveSite.mockResolvedValue(true);
  f.readPublishingSite.mockResolvedValue({ lastVersionNumber: 7 });
  f.readScopedRestoreVersion.mockImplementation(async (manager) =>
    manager === active ? before : after,
  );
  f.readExportSnapshotFiles.mockImplementation(async (manager) =>
    manager === active ? currentManifest : archivedManifest,
  );
  f.previewScopedRestore.mockResolvedValue({ previewSha256: "reviewed" });
  f.captureScopedRestoreBackup.mockImplementation(
    async (_root, _snapshot, openFile) => {
      openFile("current");
      return backup;
    },
  );
  f.consumeScopedRestoreAuthorization.mockResolvedValue(true);
  f.claimScopedRestoreAuthorization.mockResolvedValue(true);
  currentFiles.verifiedHashes.mockResolvedValue([]);
  currentFiles.stage.mockResolvedValue({ status: "staged" });
  currentFiles.discardStaged.mockResolvedValue(undefined);
});

it("verifies the prior version before consuming the grant and writing the replacement inside one transaction", async () => {
  await expect(apply()).resolves.toEqual(backup);
  expect(currentTransaction.mock.calls.map(([level]) => level)).toEqual([
    "REPEATABLE READ",
    "SERIALIZABLE",
  ]);
  expect(f.captureScopedRestoreBackup).toHaveBeenCalledWith(
    "/backup",
    {
      state: { target, version: before, publishing: { lastVersionNumber: 7 } },
      files: currentManifest,
    },
    expect.any(Function),
  );
  expect(currentFiles.streamVerified).toHaveBeenCalledWith("owner", "current");
  expect(f.captureScopedRestoreBackup.mock.invocationCallOrder[0]).toBeLessThan(
    f.consumeScopedRestoreAuthorization.mock.invocationCallOrder[0]!,
  );
  expect(f.consumeScopedRestoreAuthorization).toHaveBeenCalledWith(
    active,
    actor,
    "approval",
    expect.stringContaining("reviewed"),
    expect.any(Date),
  );
  expect(f.replaceScopedRestoreVersion).toHaveBeenCalledWith(
    active,
    before,
    after,
  );
  expect(f.replaceScopedVersionFiles).toHaveBeenCalledWith(
    active,
    { accountId: "owner", siteId: "site", snapshotId: "version" },
    archivedManifest,
    currentFiles,
    expect.any(String),
  );
  expect(f.recordAdminAudit).toHaveBeenCalledWith(
    active,
    expect.objectContaining({
      action: "restore.version.replaced",
      details: expect.objectContaining({
        preRestoreBackupId: backup.id,
        preRestoreBackupSha256: backup.sha256,
      }),
    }),
    "request",
  );
  expect(f.scheduleSeoReport).toHaveBeenCalledExactlyOnceWith(
    active,
    "version",
    expect.any(Date),
    true,
  );
  expect(verifyBoundary).toHaveBeenCalledTimes(3);
  // The orphan file sweep takes this lock before deleting unreferenced files.
  expect(f.lockSiteCapacity).toHaveBeenCalledExactlyOnceWith(active, "owner");
  expect(f.lockSiteCapacity.mock.invocationCallOrder[0]).toBeLessThan(
    f.replaceScopedVersionFiles.mock.invocationCallOrder[0]!,
  );
  expect(currentFiles.discardStaged).toHaveBeenCalledOnce();
});

it("does not use a grant after failed backup or a changed preview during backup", async () => {
  f.captureScopedRestoreBackup.mockRejectedValueOnce(
    new Error("NFS unavailable"),
  );
  await expect(apply()).rejects.toThrow("NFS unavailable");
  f.previewScopedRestore
    .mockResolvedValueOnce({ previewSha256: "reviewed" })
    .mockResolvedValueOnce({ previewSha256: "changed" });
  await expect(apply()).rejects.toThrow("changed after the preview");
  expect(f.consumeScopedRestoreAuthorization).not.toHaveBeenCalled();
  expect(f.replaceScopedRestoreVersion).not.toHaveBeenCalled();
});

it("rejects replacement on a moved version number, site restriction or missing grant", async () => {
  f.claimScopedRestoreAuthorization.mockResolvedValueOnce(false);
  await expect(apply()).rejects.toThrow("authorization is unavailable");
  expect(f.captureScopedRestoreBackup).not.toHaveBeenCalled();
  f.readScopedRestoreVersion
    .mockResolvedValueOnce(before)
    .mockResolvedValueOnce({ ...after, number: 5 });
  await expect(apply()).rejects.toThrow("conflicts with the current number");
  f.lockOwnedActiveSite.mockResolvedValueOnce(false);
  await expect(apply()).rejects.toThrow("no longer eligible");
  f.consumeScopedRestoreAuthorization.mockResolvedValueOnce(false);
  await expect(apply()).rejects.toThrow("authorization is unavailable");
  expect(f.replaceScopedRestoreVersion).not.toHaveBeenCalled();
});

it("restores an absent version after recording that its prior state was empty", async () => {
  f.readScopedRestoreVersion.mockImplementation(async (manager) =>
    manager === active ? null : after,
  );
  f.readExportSnapshotFiles.mockImplementation(async (manager) =>
    manager === active ? [] : archivedManifest,
  );
  await expect(apply()).resolves.toEqual(backup);
  expect(f.captureScopedRestoreBackup).toHaveBeenCalledWith(
    "/backup",
    {
      state: { target, version: null, publishing: { lastVersionNumber: 7 } },
      files: [],
    },
    expect.any(Function),
  );
  expect(f.insertScopedRestoreVersion).toHaveBeenCalledExactlyOnceWith(
    active,
    after,
  );
  expect(f.replaceScopedRestoreVersion).not.toHaveBeenCalled();
  expect(f.recordAdminAudit).toHaveBeenCalledOnce();
});

it("never revives a permanently deleted version or replaces a trashed one", async () => {
  f.readScopedRestoreVersion.mockImplementation(async (manager) =>
    manager === active ? null : after,
  );
  f.hasVersionDeletion.mockResolvedValue(true);
  await expect(apply()).rejects.toThrow("permanently deleted");
  f.hasVersionDeletion.mockResolvedValue(false);
  f.readScopedRestoreVersion.mockImplementation(async (manager) =>
    manager === active ? { ...before, trashExpiresAt: new Date() } : after,
  );
  await expect(apply()).rejects.toThrow("untrashed");
  expect(f.captureScopedRestoreBackup).not.toHaveBeenCalled();
  expect(f.insertScopedRestoreVersion).not.toHaveBeenCalled();
});
