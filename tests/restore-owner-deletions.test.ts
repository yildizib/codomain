import { beforeEach, expect, it, vi } from "vitest";
import { reconcileRestoredOwnerDeletions } from "../apps/worker/src/restore-owner-deletions";
import { restoreOwnerDeletionState as saveState } from "../modules/identity/src/infrastructure/owner-deletion";

const {
  deactivateOwnedMcpCredentials,
  restoreOwnerDeletionState,
  hasArchivedOwnerDeletion,
  clearLiveSelection,
  takeOwnedSitesOffline,
  discardSiteDraftLease,
  purgeOwnerAccount,
} = vi.hoisted(() => ({
  deactivateOwnedMcpCredentials: vi.fn(),
  restoreOwnerDeletionState: vi.fn(),
  hasArchivedOwnerDeletion: vi.fn(),
  clearLiveSelection: vi.fn(),
  takeOwnedSitesOffline: vi.fn(),
  discardSiteDraftLease: vi.fn(),
  purgeOwnerAccount: vi.fn(),
}));
vi.mock("../modules/identity/dist/composition.js", () => ({
  deactivateOwnedMcpCredentials,
  restoreOwnerDeletionState,
}));
vi.mock("../modules/operations/dist/composition.js", () => ({
  hasArchivedOwnerDeletion,
}));
vi.mock("../modules/publishing/dist/composition.js", () => ({
  clearLiveSelection,
}));
vi.mock("../modules/sites/dist/composition.js", () => ({
  takeOwnedSitesOffline,
}));
vi.mock("../modules/content/dist/composition.js", () => ({
  discardSiteDraftLease,
}));
vi.mock("../apps/worker/src/site-deletion", () => ({ purgeOwnerAccount }));

const manager = {} as Parameters<typeof reconcileRestoredOwnerDeletions>[0];
const accountId = "70b86131-6ff2-48e0-99d9-3ebc358143ef";
const changeId = "87086131-6ff2-48e0-99d9-3ebc358143ef";
const siteId = "97086131-6ff2-48e0-99d9-3ebc358143ef";
const at = "2026-01-02T00:00:00.000Z";
const dueAt = "2026-01-09T00:00:00.000Z";
const record = (
  state: string,
  sequence: string,
  deadline: string | null,
  occurredAt = at,
) => ({
  name: `owner-deletion-${changeId}.json`,
  data: {
    kind: "owner-deletion",
    accountId,
    state,
    sequence,
    at: occurredAt,
    dueAt: deadline,
    administrator: true,
  },
});

beforeEach(() => {
  vi.resetAllMocks();
  restoreOwnerDeletionState.mockResolvedValue(true);
  takeOwnedSitesOffline.mockResolvedValue([siteId]);
});

it("restores the original deadline and withdraws access until the account is eligible", async () => {
  await reconcileRestoredOwnerDeletions(manager, [
    record("scheduled", "1", dueAt),
  ]);
  expect(restoreOwnerDeletionState).toHaveBeenCalledExactlyOnceWith(
    manager,
    accountId,
    { dueAt: new Date(dueAt), startedAt: null, administrator: true },
  );
  expect(deactivateOwnedMcpCredentials).toHaveBeenCalledWith(
    manager,
    accountId,
    new Date(at),
    expect.any(Function),
  );
  expect(discardSiteDraftLease).toHaveBeenCalledExactlyOnceWith(
    manager,
    siteId,
  );
  expect(clearLiveSelection).toHaveBeenCalledExactlyOnceWith(manager, siteId);
});

it("preserves changes after a cancellation already included in the archive", async () => {
  hasArchivedOwnerDeletion.mockResolvedValue(true);
  await reconcileRestoredOwnerDeletions(manager, [
    record("cancelled", "2", null),
    record("scheduled", "1", dueAt),
  ]);
  expect(restoreOwnerDeletionState).not.toHaveBeenCalled();
  expect(takeOwnedSitesOffline).not.toHaveBeenCalled();
});

it("purges a permanently deleted account even when its record already existed in the archive", async () => {
  hasArchivedOwnerDeletion.mockResolvedValue(true);
  await reconcileRestoredOwnerDeletions(manager, [
    record("permanent", "2", dueAt, dueAt),
  ]);
  expect(restoreOwnerDeletionState).toHaveBeenCalledExactlyOnceWith(
    manager,
    accountId,
    { dueAt: new Date(dueAt), startedAt: new Date(dueAt), administrator: true },
  );
  expect(purgeOwnerAccount).toHaveBeenCalledExactlyOnceWith(manager, accountId);
  expect(takeOwnedSitesOffline).not.toHaveBeenCalled();
});

it("rejects invalid deadlines and events that could undo a permanent deletion", async () => {
  await expect(
    reconcileRestoredOwnerDeletions(manager, [record("scheduled", "1", at)]),
  ).rejects.toThrow("deadline");
  await expect(
    reconcileRestoredOwnerDeletions(manager, [
      record("cancelled", "1", null, "2026-01-10T00:00:00.000Z"),
      record("permanent", "2", dueAt, dueAt),
    ]),
  ).rejects.toThrow("Conflicting");
  expect(restoreOwnerDeletionState).not.toHaveBeenCalled();
});

it("will not clear a restored irreversible deletion claim or recreate a missing account", async () => {
  const repository = {
    findOne: vi
      .fn()
      .mockResolvedValueOnce({ id: accountId, deletionStartedAt: new Date(at) })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: accountId, deletionStartedAt: null }),
    update: vi.fn(),
  };
  const transaction = {
    getRepository: () => repository,
  } as unknown as Parameters<typeof saveState>[0];
  const cancelled = { dueAt: null, startedAt: null, administrator: false };
  await expect(saveState(transaction, accountId, cancelled)).rejects.toThrow(
    "undo",
  );
  await expect(saveState(transaction, accountId, cancelled)).resolves.toBe(
    false,
  );
  expect(repository.update).not.toHaveBeenCalled();
  await expect(saveState(transaction, accountId, cancelled)).resolves.toBe(
    true,
  );
  expect(repository.update).toHaveBeenCalledExactlyOnceWith(accountId, {
    deletionDueAt: null,
    deletionStartedAt: null,
    administratorDeletion: false,
  });
});
