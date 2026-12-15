import { expect, it, vi } from "vitest";
import { applyOwnerDeletion } from "../apps/api/src/owner-deletion";
import { changeOwnerDeletion } from "../modules/identity/src/infrastructure/owner-deletion";
import { OwnerDeletionDeadline1765756806780 } from "../modules/identity/src/infrastructure/migrations/1765756806780-owner-deletion-deadline";

vi.mock("../modules/identity/dist/composition.js", async () => ({
  ...(await import("../modules/identity/src/infrastructure/owner-deletion")),
  ...(await import("../modules/identity/src/infrastructure/mcp-credential")),
}));
vi.mock(
  "../modules/sites/dist/composition.js",
  async () => import("../modules/sites/src/infrastructure/site-schema"),
);

it("preserves a scheduled deadline across repeats and disallows cancellation at the deadline", async () => {
  const id = crypto.randomUUID();
  const owner = { id, sessionVersion: 3 };
  const account = { id, deletionDueAt: null as Date | null };
  const findOne = vi.fn().mockResolvedValue(account);
  const update = vi.fn(async (_id: string, change: Partial<typeof account>) => {
    Object.assign(account, change);
  });
  const transaction = {
    getRepository: () => ({ findOne, update }),
  } as unknown as Parameters<typeof changeOwnerDeletion>[0];
  const at = new Date("2026-12-16T08:30:00Z");
  const dueAt = new Date("2026-12-23T08:30:00Z");
  expect(
    await changeOwnerDeletion(transaction, owner, "cancel", () => at),
  ).toEqual({ status: "not-pending" });
  findOne.mockResolvedValueOnce(null);
  expect(
    await changeOwnerDeletion(transaction, owner, "schedule", () => at),
  ).toEqual({ status: "not-found" });
  expect(
    await changeOwnerDeletion(transaction, owner, "schedule", () => at),
  ).toEqual({ status: "scheduled", at, dueAt });
  expect(findOne).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining(owner),
      lock: { mode: "pessimistic_write" },
    }),
  );
  const before = new Date(dueAt.getTime() - 1);
  expect(
    await changeOwnerDeletion(transaction, owner, "schedule", () => before),
  ).toEqual({ status: "already-pending", dueAt });
  expect(
    await changeOwnerDeletion(transaction, owner, "cancel", () => dueAt),
  ).toEqual({ status: "deadline-passed" });
  expect(update).toHaveBeenCalledTimes(1);
  expect(
    await changeOwnerDeletion(transaction, owner, "cancel", () => before),
  ).toEqual({ status: "cancelled", at: before });
  expect(update).toHaveBeenLastCalledWith(id, { deletionDueAt: null });
});

it("refuses to roll back the deadline column while a deletion is pending", async () => {
  const existsBy = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const addColumn = vi.fn();
  const dropColumn = vi.fn();
  const runner = {
    manager: { getRepository: () => ({ existsBy }) },
    addColumn,
    dropColumn,
  } as unknown as Parameters<OwnerDeletionDeadline1765756806780["up"]>[0];
  const migration = new OwnerDeletionDeadline1765756806780();
  await migration.up(runner);
  expect(addColumn).toHaveBeenCalledWith(
    "identity_account",
    expect.objectContaining({ name: "deletion_due_at", isNullable: true }),
  );
  await expect(migration.down(runner)).rejects.toThrow(
    "pending account deletions",
  );
  expect(dropColumn).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropColumn).toHaveBeenCalledWith(
    "identity_account",
    "deletion_due_at",
  );
});

it("takes owned sites offline and retires credentials and draft access only when scheduling", async () => {
  const owner = { id: crypto.randomUUID(), sessionVersion: 0 };
  const siteId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const tokenId = crypto.randomUUID();
  const account = { id: owner.id, deletionDueAt: null as Date | null };
  const retireCredentials = vi.fn();
  const recordSecurity = vi.fn();
  const updateSite = vi.fn();
  const discardLease = vi.fn();
  const discardUploads = vi.fn();
  const retireLink = vi.fn().mockResolvedValue({ affected: 1 });
  const clearLive = vi.fn();
  const repositories = new Map<string, object>([
    [
      "PasswordAccount",
      {
        findOne: vi.fn().mockResolvedValue(account),
        update: async (_id: string, change: Partial<typeof account>) => {
          Object.assign(account, change);
        },
      },
    ],
    [
      "McpCredential",
      {
        find: vi.fn().mockResolvedValue([{ id: tokenId }]),
        update: retireCredentials,
      },
    ],
    ["McpSecurityLedger", { insert: recordSecurity }],
    [
      "Site",
      {
        find: vi.fn().mockResolvedValue([{ id: siteId, linkGeneration: 3 }]),
        update: updateSite,
      },
    ],
    ["SiteDraft", { findOne: vi.fn().mockResolvedValue({ id: draftId }) }],
    ["DraftLease", { delete: discardLease }],
    ["UploadSession", { delete: discardUploads }],
    ["DraftLink", { update: retireLink }],
    ["PublishingSite", { update: clearLive }],
  ]);
  const transaction = {
    getRepository: (schema: { options: { name: string } }) => {
      const repository = repositories.get(schema.options.name);
      if (!repository)
        throw new Error(`Unexpected repository: ${schema.options.name}`);
      return repository;
    },
  } as unknown as Parameters<typeof applyOwnerDeletion>[0];
  expect(
    (await applyOwnerDeletion(transaction, owner, "schedule")).status,
  ).toBe("scheduled");
  expect(retireCredentials).toHaveBeenCalledWith(
    { accountId: owner.id, state: "active" },
    { state: "inactive" },
  );
  expect(recordSecurity).toHaveBeenCalledWith(
    expect.objectContaining({
      accountId: owner.id,
      tokenId,
      state: "inactive",
    }),
  );
  expect(updateSite).toHaveBeenCalledWith(siteId, {
    state: "offline",
    linkGeneration: 4,
  });
  expect(discardLease).toHaveBeenCalledWith({ draftId });
  expect(discardUploads).toHaveBeenCalledWith({ draftId });
  expect(retireLink).toHaveBeenCalledWith(
    { activeSiteId: siteId },
    { activeSiteId: null },
  );
  expect(clearLive).toHaveBeenCalledWith({ siteId }, { liveVersionId: null });
  expect(
    (await applyOwnerDeletion(transaction, owner, "schedule")).status,
  ).toBe("already-pending");
  expect((await applyOwnerDeletion(transaction, owner, "cancel")).status).toBe(
    "cancelled",
  );
  expect(retireCredentials).toHaveBeenCalledTimes(1);
  expect(updateSite).toHaveBeenCalledTimes(1);
});
