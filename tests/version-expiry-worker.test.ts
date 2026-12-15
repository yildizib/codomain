import { expect, it, vi } from "vitest";
import { sweepRecoveryRecords } from "../apps/worker/src/site-deletion";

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
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  lockVerifiedSiteOwner: stubs.lockOwner,
  startDueOwnerDeletions: stubs.startDueOwnerDeletions,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  PostgresSitePurge: class {
    expire = stubs.expireSites;
  },
  lockOwnedActiveSite: stubs.lockSite,
  readSiteAccountId: stubs.siteOwner,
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
}));

it("rechecks expiry under account and site locks before reclaiming references", async () => {
  const accountId = crypto.randomUUID();
  const due = { siteId: "owned", id: "expired" };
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
      await release(command.versionIds);
    },
  );
  await sweepRecoveryRecords(database, undefined, {
    discardVerifiedAccount: vi.fn(),
  });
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
  expect(stubs.release).toHaveBeenCalledExactlyOnceWith(
    manager,
    { accountId, siteId: due.siteId },
    [due.id],
  );
});
