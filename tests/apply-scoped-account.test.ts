import { beforeEach, expect, it, vi } from "vitest";
import { applyScopedAccount } from "../apps/worker/src/apply-scoped-account";

const f = vi.hoisted(() => ({
  deleteSiteDraft: vi.fn(),
  discardSiteDraftLease: vi.fn(),
  readExportSnapshotFiles: vi.fn(),
  readSiteDraft: vi.fn(),
  releaseSiteSnapshotFiles: vi.fn(),
  replaceScopedSiteContent: vi.fn(),
  deleteSiteDraftLinks: vi.fn(),
  readPublishingSite: vi.fn(),
  readScopedRestoreVersions: vi.fn(),
  replaceScopedRestoreVersions: vi.fn(),
  retireVersionCounter: vi.fn(),
  revokeDraftLink: vi.fn(),
  listOwnedSites: vi.fn(),
  readScopedRestoreSite: vi.fn(),
  replaceScopedRestoreSites: vi.fn(),
  hasPermanentOwnerDeletion: vi.fn(),
  hasSiteDeletion: vi.fn(),
  hasVersionDeletion: vi.fn(),
  insertScopedRestoreAccount: vi.fn(),
  readScopedRestoreAccount: vi.fn(),
  replaceScopedRestoreAccount: vi.fn(),
  lockActiveAdmin: vi.fn(),
  lockSiteOwnerAccess: vi.fn(),
  lockSiteCapacity: vi.fn(),
  readScopedNotificationPreferences: vi.fn(),
  restoreNotificationPreferences: vi.fn(),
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
vi.mock("../modules/communications/dist/composition.js", () => f);
vi.mock("../apps/worker/src/scoped-restore-preview", async (original) => ({
  ...(await original<
    typeof import("../apps/worker/src/scoped-restore-preview")
  >()),
  previewScopedRestore: f.previewScopedRestore,
}));

type Input = Parameters<typeof applyScopedAccount>[0];
type Manager = Input["current"]["manager"];
const active = {} as Manager;
const source = {} as Manager;
const target = { scope: "account", accountId: "owner" } as const;
const command = {
  kind: "scoped-restore",
  target,
  backupManifestSha256: "manifest",
  previewSha256: "reviewed",
  reason: "Fixture recovery",
} as const;
const currentFiles = {
  stage: vi.fn(),
  discardStaged: vi.fn(),
  streamVerified: vi.fn(),
  verifiedHashes: vi.fn(),
};
const allocate = vi.fn();
const release = vi.fn();
const optOuts = [{ accountId: "owner", category: "product", enabled: false }];
const account = (language: string) => ({ id: "owner", language });
const owned = (id: string, state = "online") => ({ id, state });
const site = (id: string, name: string) => ({ id, name });
const order = (mock: { mock: { invocationCallOrder: number[] } }) =>
  mock.mock.invocationCallOrder[0]!;
const apply = (changes: Partial<Input> = {}) =>
  applyScopedAccount({
    current: {
      transaction: (_level: string, run: (m: Manager) => unknown) =>
        run(active),
    } as unknown as Input["current"],
    archived: {
      transaction: (_level: string, run: (m: Manager) => unknown) =>
        run(source),
    } as unknown as Input["archived"],
    actor: { adminId: "admin", version: 3, sessionDigest: "session" },
    authorizationId: "approval",
    requestId: "request",
    command,
    evidence: {
      point: "point",
      manifestSha256: "manifest",
      ledgerSha256: "ledger",
    },
    currentFiles: currentFiles as unknown as Input["currentFiles"],
    archivedFiles: {
      streamVerified: vi.fn(),
    } as unknown as Input["archivedFiles"],
    backupDirectory: "/backup",
    verifyBoundary: vi.fn(),
    ...changes,
  });

beforeEach(() => {
  vi.resetAllMocks();
  f.previewScopedRestore.mockResolvedValue({ previewSha256: "reviewed" });
  f.lockActiveAdmin.mockResolvedValue(true);
  f.lockSiteOwnerAccess.mockResolvedValue("available");
  f.lockSiteCapacity.mockResolvedValue({
    limit: 1,
    inUse: 2,
    allocate,
    release,
  });
  f.claimScopedRestoreAuthorization.mockResolvedValue(true);
  f.consumeScopedRestoreAuthorization.mockResolvedValue(true);
  f.hasPermanentOwnerDeletion.mockResolvedValue(false);
  f.hasSiteDeletion.mockResolvedValue(false);
  f.hasVersionDeletion.mockResolvedValue(false);
  f.readScopedNotificationPreferences.mockResolvedValue(optOuts);
  f.readScopedRestoreAccount.mockImplementation(async (manager) =>
    account(manager === active ? "tr" : "en"),
  );
  // "new" was created after the point; "old" was removed after it.
  f.listOwnedSites.mockImplementation(async (manager) =>
    manager === active
      ? [owned("new"), owned("kept"), owned("leaving", "purging")]
      : [owned("old", "trash"), owned("kept")],
  );
  f.readScopedRestoreSite.mockImplementation(async (manager, _account, id) =>
    site(id, manager === active ? "current" : "archived"),
  );
  f.readPublishingSite.mockResolvedValue({ lastVersionNumber: 1 });
  f.readScopedRestoreVersions.mockImplementation(async (_manager, id) => [
    { id: `${id}-v1` },
  ]);
  f.readSiteDraft.mockImplementation(async (_manager, id) => ({
    id: `${id}-draft`,
    settings: {},
  }));
  f.readExportSnapshotFiles.mockImplementation(async (manager, scope) => [
    {
      path: "index.html",
      sha256: `${manager === active ? "now" : "then"}-${scope.snapshotId}`,
      size: 4,
    },
  ]);
  f.captureScopedRestoreBackup.mockResolvedValue({
    id: "backup",
    sha256: "proof",
  });
  f.replaceScopedRestoreSites.mockResolvedValue(0);
  currentFiles.verifiedHashes.mockResolvedValue([]);
  currentFiles.stage.mockResolvedValue({ status: "staged" });
  currentFiles.discardStaged.mockResolvedValue(undefined);
});

it("replaces every site and the profile in one audited transaction", async () => {
  await expect(apply()).resolves.toEqual({ id: "backup", sha256: "proof" });
  const [, backup] = f.captureScopedRestoreBackup.mock.calls[0]!;
  expect(backup.state).toMatchObject({
    target,
    account: account("tr"),
    sites: [
      { site: site("kept", "current"), versions: [{ id: "kept-v1" }] },
      { site: site("new", "current"), draft: { id: "new-draft" } },
    ],
  });
  expect(
    backup.files.map(({ snapshotId }: { snapshotId: string }) => snapshotId),
  ).toEqual(["kept-v1", "kept-draft", "new-v1", "new-draft"]);
  expect(currentFiles.stage.mock.calls.map(([, { sha256 }]) => sha256)).toEqual(
    ["then-kept-v1", "then-kept-draft", "then-old-v1", "then-old-draft"],
  );
  expect(f.replaceScopedRestoreAccount).toHaveBeenCalledExactlyOnceWith(
    active,
    account("en"),
  );
  expect(f.replaceScopedRestoreSites).toHaveBeenCalledExactlyOnceWith(
    active,
    "owner",
    [site("kept", "archived"), site("old", "archived")],
    ["new"],
    expect.any(Date),
  );
  expect(
    f.replaceScopedSiteContent.mock.calls.map(([, owner]) => owner),
  ).toEqual([
    { accountId: "owner", siteId: "kept" },
    { accountId: "owner", siteId: "old" },
  ]);
  expect(f.replaceScopedRestoreVersions).toHaveBeenCalledTimes(2);
  expect(f.revokeDraftLink.mock.calls.map(([, id]) => id)).toEqual([
    "kept",
    "old",
  ]);
  expect(f.recordAdminAudit).toHaveBeenCalledExactlyOnceWith(
    active,
    expect.objectContaining({
      action: "restore.account.replaced",
      details: expect.objectContaining({ preRestoreBackupId: "backup" }),
    }),
    "request",
  );
  expect(f.insertScopedRestoreAccount).not.toHaveBeenCalled();
  expect(f.restoreNotificationPreferences).not.toHaveBeenCalled();
});

it("removes the content of a newer site before its row and leaves a purging site alone", async () => {
  await apply();
  const owner = { accountId: "owner", siteId: "new" };
  expect(f.deleteSiteDraftLinks).toHaveBeenCalledExactlyOnceWith(
    active,
    "new",
    "new-draft",
  );
  expect(f.discardSiteDraftLease).toHaveBeenCalledExactlyOnceWith(
    active,
    "new",
  );
  expect(f.deleteSiteDraft).toHaveBeenCalledExactlyOnceWith(active, "new");
  expect(f.releaseSiteSnapshotFiles).toHaveBeenCalledExactlyOnceWith(
    active,
    owner,
  );
  expect(f.retireVersionCounter).toHaveBeenCalledExactlyOnceWith(active, owner);
  expect(order(f.retireVersionCounter)).toBeLessThan(
    order(f.replaceScopedRestoreSites),
  );
  expect(order(f.discardSiteDraftLease)).toBeLessThan(order(f.deleteSiteDraft));
  expect(order(f.releaseSiteSnapshotFiles)).toBeLessThan(
    order(f.replaceScopedRestoreSites),
  );
  expect(
    f.readScopedRestoreSite.mock.calls.some(([, , id]) => id === "leaving"),
  ).toBe(false);
});

it("moves used slots by the exact change, also above the limit", async () => {
  f.replaceScopedRestoreSites.mockResolvedValueOnce(2);
  await apply();
  expect(allocate).toHaveBeenCalledTimes(2);
  expect(release).not.toHaveBeenCalled();
  f.replaceScopedRestoreSites.mockResolvedValueOnce(-2);
  await apply();
  expect(allocate).toHaveBeenCalledTimes(2);
  expect(release).toHaveBeenCalledTimes(2);
});

it("returns an absent account before its capacity is locked", async () => {
  f.readScopedRestoreAccount.mockImplementation(async (manager) =>
    manager === active ? null : account("en"),
  );
  f.listOwnedSites.mockImplementation(async (manager) =>
    manager === active ? [] : [owned("kept")],
  );
  f.lockSiteOwnerAccess.mockResolvedValue("missing");
  await apply();
  expect(f.captureScopedRestoreBackup.mock.calls[0]?.[1]).toEqual({
    state: { target, account: null, sites: [] },
    files: [],
  });
  expect(f.insertScopedRestoreAccount).toHaveBeenCalledExactlyOnceWith(
    active,
    account("en"),
  );
  expect(f.restoreNotificationPreferences).toHaveBeenCalledExactlyOnceWith(
    active,
    optOuts,
  );
  expect(order(f.consumeScopedRestoreAuthorization)).toBeLessThan(
    order(f.insertScopedRestoreAccount),
  );
  expect(order(f.insertScopedRestoreAccount)).toBeLessThan(
    order(f.lockSiteCapacity),
  );
  expect(f.replaceScopedRestoreAccount).not.toHaveBeenCalled();
});

it("refuses permanently deleted or unavailable records before taking a backup", async () => {
  f.hasPermanentOwnerDeletion.mockResolvedValueOnce(true);
  await expect(apply()).rejects.toThrow("account was permanently deleted");
  f.hasSiteDeletion.mockResolvedValueOnce(true);
  await expect(apply()).rejects.toThrow("site was permanently deleted");
  f.hasVersionDeletion.mockResolvedValueOnce(true);
  await expect(apply()).rejects.toThrow("version was permanently deleted");
  f.readScopedRestoreAccount
    .mockResolvedValueOnce(account("tr"))
    .mockResolvedValueOnce(null);
  await expect(apply()).rejects.toThrow("unavailable in the archive");
  await expect(
    apply({
      command: {
        ...command,
        target: { scope: "site", accountId: "owner", siteId: "kept" },
      },
    }),
  ).rejects.toThrow("exact verified account scope");
  expect(f.captureScopedRestoreBackup).not.toHaveBeenCalled();
});

it("stops when a site changes during backup or the owner is restricted", async () => {
  f.captureScopedRestoreBackup.mockImplementationOnce(async () => {
    f.readSiteDraft.mockResolvedValue({ id: "edited", settings: {} });
    return { id: "backup", sha256: "proof" };
  });
  await expect(apply()).rejects.toThrow("no longer matches");
  f.lockSiteOwnerAccess.mockResolvedValueOnce("restricted");
  await expect(apply()).rejects.toThrow("no longer eligible");
  expect(f.replaceScopedRestoreSites).not.toHaveBeenCalled();
  expect(f.consumeScopedRestoreAuthorization).not.toHaveBeenCalled();
  expect(currentFiles.discardStaged).toHaveBeenCalledTimes(2);
});
