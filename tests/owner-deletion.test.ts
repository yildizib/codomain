import { expect, it, vi } from "vitest";
import { changeOwnerDeletion } from "../modules/identity/src/infrastructure/owner-deletion";
import { OwnerDeletionDeadline1765756806780 } from "../modules/identity/src/infrastructure/migrations/1765756806780-owner-deletion-deadline";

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
