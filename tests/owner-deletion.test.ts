import { expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyOwnerDeletion } from "../apps/api/src/owner-deletion";
import {
  changeOwnerDeletion,
  startDueOwnerDeletions,
} from "../modules/identity/src/infrastructure/owner-deletion";
import { OwnerDeletionDeadline1765756806780 } from "../modules/identity/src/infrastructure/migrations/1765756806780-owner-deletion-deadline";
import { PermanentOwnerDeletion1765756806800 } from "../modules/identity/src/infrastructure/migrations/1765756806800-permanent-owner-deletion";
import { protectPendingOwnerDeletionChanges } from "../modules/operations/src/infrastructure/owner-deletion-ledger";
import { OwnerDeletionLedger1765756806790 } from "../modules/operations/src/infrastructure/migrations/1765756806790-owner-deletion-ledger";

vi.mock("../modules/identity/dist/composition.js", async () => ({
  ...(await import("../modules/identity/src/infrastructure/owner-deletion")),
  ...(await import("../modules/identity/src/infrastructure/mcp-credential")),
}));
vi.mock(
  "../modules/sites/dist/composition.js",
  async () => import("../modules/sites/src/infrastructure/site-schema"),
);
vi.mock("../modules/operations/dist/composition.js", async (original) => ({
  ...(await original<
    typeof import("../modules/operations/dist/composition.js")
  >()),
  ...(await import("../modules/operations/src/infrastructure/owner-deletion-ledger")),
}));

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
  expect(update).toHaveBeenLastCalledWith(id, {
    deletionDueAt: null,
    administratorDeletion: false,
  });
  expect(
    await changeOwnerDeletion(
      transaction,
      owner,
      "schedule",
      () => at,
      "administrator",
    ),
  ).toEqual({ status: "scheduled", at, dueAt });
  expect(
    await changeOwnerDeletion(transaction, owner, "cancel", () => before),
  ).toEqual({ status: "wrong-initiator" });
  expect(
    await changeOwnerDeletion(
      transaction,
      owner,
      "cancel",
      () => before,
      "administrator",
    ),
  ).toEqual({ status: "cancelled", at: before });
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
  const recordDeletion = vi.fn();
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
    ["OwnerDeletionLedger", { insert: recordDeletion }],
    [
      "Site",
      {
        find: vi
          .fn()
          .mockResolvedValue([
            { id: siteId, linkGeneration: 3, state: "online" },
          ]),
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
    onlineBeforeOwnerDeletion: true,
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
  expect(recordDeletion.mock.calls.map(([entry]) => entry.state)).toEqual([
    "scheduled",
    "cancelled",
  ]);
});

it("retries independent deletion evidence without duplicating or marking unwritten entries", async () => {
  const directory = await mkdtemp(join(tmpdir(), "owner-deletion-fixture-"));
  try {
    const entry = {
      id: crypto.randomUUID(),
      accountId: crypto.randomUUID(),
      sequence: "1",
      state: "scheduled",
      occurredAt: new Date("2026-12-16T00:00:00Z"),
      dueAt: new Date("2026-12-23T00:00:00Z"),
    };
    const find = vi.fn().mockResolvedValue([entry]);
    const update = vi.fn();
    const manager = {
      getRepository: () => ({ find, update }),
    } as unknown as Parameters<typeof protectPendingOwnerDeletionChanges>[0];
    const verify = vi
      .fn()
      .mockRejectedValueOnce(new Error("fixture mount unavailable"))
      .mockResolvedValue(undefined);
    await expect(
      protectPendingOwnerDeletionChanges(manager, directory, verify),
    ).rejects.toThrow("fixture mount unavailable");
    expect(update).not.toHaveBeenCalled();
    await protectPendingOwnerDeletionChanges(manager, directory, verify);
    await protectPendingOwnerDeletionChanges(manager, directory, verify);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ order: { sequence: "ASC" } }),
    );
    expect(update).toHaveBeenCalledTimes(2);
    const file = await readFile(
      join(directory, `owner-deletion-${entry.id}.json`),
      "utf8",
    );
    expect(JSON.parse(file)).toEqual({
      kind: "owner-deletion",
      sequence: "1",
      accountId: entry.accountId,
      state: entry.state,
      dueAt: entry.dueAt.toISOString(),
      at: entry.occurredAt.toISOString(),
    });
  } finally {
    await rm(directory, { recursive: true });
  }
});

it("keeps existing independent recovery records across attempted migration rollback", async () => {
  const exists = vi.fn().mockResolvedValue(true);
  const migration = new OwnerDeletionLedger1765756806790();
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const runner = {
    manager: { getRepository: () => ({ exists }) },
    createTable,
    dropTable,
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(createTable).toHaveBeenCalledWith(
    expect.objectContaining({
      name: "operations_owner_deletion_ledger",
    }),
  );
  await expect(migration.down(runner)).rejects.toThrow("recovery records");
  expect(dropTable).not.toHaveBeenCalled();
  exists.mockResolvedValue(false);
  await migration.down(runner);
  expect(dropTable).toHaveBeenCalledWith("operations_owner_deletion_ledger");
});

it("records due deletion under the account lock and skips candidates already claimed", async () => {
  const dueAt = new Date("2026-12-23T10:00:00Z");
  const id = crypto.randomUUID();
  const claimed = crypto.randomUUID();
  const find = vi.fn().mockResolvedValue([{ id: claimed }, { id }]);
  const findOne = vi
    .fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ id, deletionDueAt: dueAt });
  const update = vi.fn();
  const transaction = { getRepository: () => ({ findOne, update }) };
  const manager = {
    getRepository: () => ({ find }),
    transaction: (work: (value: typeof transaction) => Promise<void>) =>
      work(transaction),
  } as unknown as Parameters<typeof startDueOwnerDeletions>[0];
  const record = vi.fn();
  await startDueOwnerDeletions(manager, dueAt, record);
  expect(find).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        deletionDueAt: expect.objectContaining({
          value: dueAt,
          type: "lessThanOrEqual",
        }),
        deletionStartedAt: expect.objectContaining({ type: "isNull" }),
      },
    }),
  );
  expect(findOne).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ id }),
      lock: { mode: "pessimistic_write" },
    }),
  );
  expect(record).toHaveBeenCalledExactlyOnceWith(transaction, {
    accountId: id,
    state: "permanent",
    dueAt,
    occurredAt: dueAt,
  });
  expect(update).toHaveBeenCalledExactlyOnceWith(id, {
    deletionStartedAt: dueAt,
  });
  expect(record.mock.invocationCallOrder[0]!).toBeLessThan(
    update.mock.invocationCallOrder[0]!,
  );
});

it("retains irreversible claims when rollback is attempted", async () => {
  const existsBy = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const migration = new PermanentOwnerDeletion1765756806800();
  const addColumn = vi.fn();
  const createIndex = vi.fn();
  const dropIndex = vi.fn();
  const dropColumn = vi.fn();
  const runner = {
    manager: { getRepository: () => ({ existsBy }) },
    addColumn,
    createIndex,
    dropIndex,
    dropColumn,
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(addColumn).toHaveBeenCalledWith(
    "identity_account",
    expect.objectContaining({ name: "deletion_started_at" }),
  );
  expect(createIndex).toHaveBeenCalledWith(
    "identity_account",
    expect.objectContaining({
      columnNames: ["deletion_started_at", "deletion_due_at", "id"],
    }),
  );
  await expect(migration.down(runner)).rejects.toThrow(
    "permanent account deletion",
  );
  expect(dropIndex).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropColumn).toHaveBeenCalledWith(
    "identity_account",
    "deletion_started_at",
  );
});
