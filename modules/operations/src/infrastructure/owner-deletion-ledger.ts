import { randomUUID } from "node:crypto";
import { EntitySchema, IsNull, Not, type EntityManager } from "typeorm";
import { appendRecoveryFile } from "./site-deletion-ledger.js";

type OwnerDeletionChange = {
  accountId: string;
  occurredAt: Date;
  administrator?: boolean;
} & (
  | { state: "scheduled" | "permanent"; dueAt: Date }
  | { state: "cancelled"; dueAt: null }
);

type OwnerDeletionEntry = OwnerDeletionChange & {
  id: string;
  sequence: string;
  protectedAt: Date | null;
  purgedAt: Date | null;
};

export const ownerDeletionLedger = new EntitySchema<OwnerDeletionEntry>({
  name: "OwnerDeletionLedger",
  tableName: "operations_owner_deletion_ledger",
  columns: {
    id: { type: "uuid", primary: true },
    sequence: { type: "bigint", generated: "increment" },
    accountId: { name: "account_id", type: "uuid" },
    state: { type: "varchar" },
    dueAt: { name: "due_at", type: "timestamptz", nullable: true },
    occurredAt: { name: "occurred_at", type: "timestamptz" },
    protectedAt: { name: "protected_at", type: "timestamptz", nullable: true },
    purgedAt: { name: "purged_at", type: "timestamptz", nullable: true },
    administrator: { type: "boolean", default: false },
  },
});

export async function recordOwnerDeletionChange(
  manager: EntityManager,
  change: OwnerDeletionChange,
) {
  await manager.getRepository(ownerDeletionLedger).insert({
    id: randomUUID(),
    ...change,
  });
}

export function hasArchivedOwnerDeletion(manager: EntityManager, id: string) {
  return manager.getRepository(ownerDeletionLedger).existsBy({ id });
}

export function hasPermanentOwnerDeletion(
  manager: EntityManager,
  accountId: string,
) {
  return manager
    .getRepository(ownerDeletionLedger)
    .existsBy({ accountId, state: "permanent" });
}

export async function purgeProtectedOwnerDeletions(
  manager: EntityManager,
  purge: (transaction: EntityManager, accountId: string) => Promise<void>,
) {
  const pending = {
    state: "permanent" as const,
    protectedAt: Not(IsNull()),
    purgedAt: IsNull(),
  };
  const candidates = await manager.getRepository(ownerDeletionLedger).find({
    where: pending,
    select: { id: true },
    order: { sequence: "ASC" },
    take: 20,
  });
  for (const { id } of candidates) {
    await manager.transaction(async (transaction) => {
      const ledger = transaction.getRepository(ownerDeletionLedger);
      const entry = await ledger.findOne({
        where: { ...pending, id },
        lock: { mode: "pessimistic_write" },
      });
      if (!entry) return;
      await purge(transaction, entry.accountId);
      await ledger.update(id, { purgedAt: new Date() });
    });
  }
}

export async function protectPendingOwnerDeletionChanges(
  manager: EntityManager,
  directory: string,
  verifyMount: (directory: string) => Promise<void>,
  write: typeof appendRecoveryFile = appendRecoveryFile,
) {
  const ledger = manager.getRepository(ownerDeletionLedger);
  const pending = await ledger.find({
    where: { protectedAt: IsNull() },
    order: { sequence: "ASC" },
    take: 20,
  });
  if (pending.length === 0) return;
  await verifyMount(directory);
  for (const {
    id,
    sequence,
    accountId,
    state,
    dueAt,
    occurredAt,
    administrator,
  } of pending) {
    await write(directory, `owner-deletion-${id}.json`, {
      kind: "owner-deletion",
      sequence,
      accountId,
      state,
      dueAt,
      at: occurredAt,
      ...(administrator && { administrator: true }),
    });
    await ledger.update(
      { id, protectedAt: IsNull() },
      { protectedAt: new Date() },
    );
  }
}
