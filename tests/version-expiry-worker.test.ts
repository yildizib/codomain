import { expect, it, vi } from "vitest";
import { sweepRecoveryRecords } from "../apps/worker/src/site-deletion";
import { sweepSuspensionCleanup } from "../apps/worker/src/suspension-cleanup";

const stubs = vi.hoisted(() => ({
  expireSites: vi.fn(),
  expiredVersions: vi.fn(),
  siteOwner: vi.fn(),
  lockSite: vi.fn(),
  lockOwner: vi.fn(),
  startDueOwnerDeletions: vi.fn(),
  lockAccount: vi.fn(),
  purge: vi.fn(),
  release: vi.fn(),
  recordVersionDeletion: vi.fn(),
  pendingOwners: vi.fn().mockResolvedValue([]),
  pendingSites: vi.fn().mockResolvedValue([]),
  lockSuspensionOwner: vi.fn(),
  lockSuspensionSite: vi.fn(),
  ownedSites: vi.fn(),
  discardLease: vi.fn(),
  finishOwnerCleanup: vi.fn(),
  finishSiteCleanup: vi.fn(),
  withRecoveryLedgerCopies: vi.fn(),
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  lockVerifiedSiteOwner: stubs.lockOwner,
  startDueOwnerDeletions: stubs.startDueOwnerDeletions,
  pendingOwnerSuspensionCleanup: stubs.pendingOwners,
  lockVerifiedOwnerForSuspension: stubs.lockSuspensionOwner,
  finishOwnerSuspensionCleanup: stubs.finishOwnerCleanup,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  PostgresSitePurge: class {
    expire = stubs.expireSites;
    expireAdministratorDeletions = vi.fn();
  },
  lockOwnedActiveSite: stubs.lockSite,
  readSiteAccountId: stubs.siteOwner,
  pendingSiteSuspensionCleanup: stubs.pendingSites,
  lockSiteForSuspension: stubs.lockSuspensionSite,
  ownedSitesForSuspensionCleanup: stubs.ownedSites,
  finishSiteSuspensionCleanup: stubs.finishSiteCleanup,
}));
vi.mock("../modules/usage/dist/composition.js", () => ({
  lockAccountCapacity: stubs.lockAccount,
}));
vi.mock("../modules/publishing/dist/composition.js", () => ({
  listExpiredVersions: stubs.expiredVersions,
  changeVersionLifecycle: stubs.purge,
}));
vi.mock("../modules/content/dist/composition.js", () => ({
  releaseSnapshotFiles: stubs.release,
  discardSiteDraftLease: stubs.discardLease,
}));
vi.mock("../modules/operations/dist/composition.js", async (original) => ({
  ...(await original<
    typeof import("../modules/operations/dist/composition.js")
  >()),
  withRecoveryLedgerCopies: stubs.withRecoveryLedgerCopies,
  recordPendingVersionDeletions: stubs.recordVersionDeletion,
}));

it("keeps the write fence until cleanup succeeds and skips stale suspension candidates", async () => {
  const manager = {};
  const database = {
    manager,
    transaction: async (apply: (value: object) => Promise<void>) =>
      apply(manager),
  } as unknown as Parameters<typeof sweepSuspensionCleanup>[0];
  stubs.pendingOwners
    .mockResolvedValueOnce([{ id: "owner" }])
    .mockResolvedValueOnce([{ id: "stale" }, { id: "owner" }]);
  stubs.lockSuspensionOwner
    .mockResolvedValueOnce({ suspensionCleanupPending: true })
    .mockResolvedValueOnce({ suspensionCleanupPending: false })
    .mockResolvedValue({ suspensionCleanupPending: true });
  stubs.ownedSites.mockResolvedValue([{ id: "first" }, { id: "second" }]);
  stubs.pendingSites.mockResolvedValueOnce([
    { id: "cleared", accountId: "neighbor" },
    { id: "pending", accountId: "neighbor" },
  ]);
  stubs.lockSuspensionSite
    .mockResolvedValueOnce({ suspensionCleanupPending: false })
    .mockResolvedValueOnce({ suspensionCleanupPending: true });
  stubs.discardLease.mockRejectedValueOnce(new Error("Cleanup unavailable"));
  await expect(sweepSuspensionCleanup(database)).rejects.toThrow(
    "Cleanup unavailable",
  );
  expect(stubs.finishOwnerCleanup).not.toHaveBeenCalled();
  expect(stubs.finishSiteCleanup).not.toHaveBeenCalled();

  await sweepSuspensionCleanup(database);
  expect(stubs.discardLease.mock.calls.map(([, siteId]) => siteId)).toEqual([
    "first",
    "first",
    "second",
    "pending",
  ]);
  expect(stubs.finishOwnerCleanup).toHaveBeenCalledExactlyOnceWith(
    manager,
    "owner",
  );
  expect(stubs.finishSiteCleanup).toHaveBeenCalledExactlyOnceWith(
    manager,
    "pending",
  );
  expect(stubs.lockSuspensionSite).toHaveBeenLastCalledWith(
    manager,
    "neighbor",
    "pending",
  );
});

it("rechecks expiry under account and site locks and queues protection before reclamation", async () => {
  const accountId = crypto.randomUUID();
  const due = { siteId: "owned", id: "expired", number: 3 };
  const manager = {};
  const transaction = vi.fn(async (execute: (value: object) => Promise<void>) =>
    execute(manager),
  );
  const database = { manager, transaction } as unknown as Parameters<
    typeof sweepRecoveryRecords
  >[0];
  stubs.expiredVersions.mockResolvedValue([
    { siteId: "gone", id: "gone-version" },
    { siteId: "pending-deletion", id: "preserved-version" },
    { siteId: "locked", id: "retained" },
    due,
  ]);
  stubs.siteOwner.mockResolvedValueOnce(undefined).mockResolvedValue(accountId);
  stubs.lockOwner.mockResolvedValueOnce(false).mockResolvedValue(true);
  stubs.lockSite.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  stubs.purge.mockImplementation(
    async (_manager, _site, command, _now, release) => {
      await release(command.versionIds, [due]);
    },
  );
  await sweepRecoveryRecords(database, undefined, vi.fn());
  expect(transaction).toHaveBeenCalledTimes(3);
  expect(stubs.lockSite).toHaveBeenCalledTimes(2);
  expect(stubs.lockAccount).toHaveBeenLastCalledWith(manager, accountId);
  expect(stubs.lockSite).toHaveBeenLastCalledWith(
    manager,
    accountId,
    due.siteId,
    "pessimistic_write",
  );
  expect(stubs.purge).toHaveBeenCalledExactlyOnceWith(
    manager,
    due.siteId,
    {
      action: "purge",
      versionIds: [due.id],
      expiredOnly: true,
    },
    expect.any(Date),
    expect.any(Function),
  );
  expect(stubs.recordVersionDeletion).toHaveBeenCalledExactlyOnceWith(
    manager,
    { accountId, siteId: due.siteId },
    [due],
    expect.any(Date),
  );
  expect(stubs.release).not.toHaveBeenCalled();
});

it("enforces the due owner deletion before trying unavailable independent storage", async () => {
  const manager = {};
  const database = { manager } as unknown as Parameters<
    typeof sweepRecoveryRecords
  >[0];
  const discard = vi.fn();
  stubs.startDueOwnerDeletions.mockClear();
  stubs.expiredVersions.mockResolvedValueOnce([]);
  stubs.withRecoveryLedgerCopies.mockRejectedValueOnce(
    new Error("NFS unavailable"),
  );

  await expect(
    sweepRecoveryRecords(database, "/recovery", discard, "/witness"),
  ).rejects.toThrow("NFS unavailable");
  expect(stubs.startDueOwnerDeletions).toHaveBeenCalledExactlyOnceWith(
    manager,
    expect.any(Date),
    expect.any(Function),
  );
  expect(stubs.startDueOwnerDeletions).toHaveBeenCalledBefore(
    stubs.withRecoveryLedgerCopies,
  );
  expect(discard).not.toHaveBeenCalled();
});
