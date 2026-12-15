import { randomUUID } from "node:crypto";
import { EntitySchema, IsNull, type EntityManager } from "typeorm";
import { appendRecoveryFile } from "./site-deletion-ledger.js";

type OwnerDeletionChange = {
  accountId: string;
  occurredAt: Date;
} & (
  | { state: "scheduled" | "permanent"; dueAt: Date }
  | { state: "cancelled"; dueAt: null }
);

type OwnerDeletionEntry = OwnerDeletionChange & {
  id: string;
  sequence: string;
  protectedAt: Date | null;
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

export async function protectPendingOwnerDeletionChanges(
  manager: EntityManager,
  directory: string,
  verifyMount: (directory: string) => Promise<void>,
) {
  const ledger = manager.getRepository(ownerDeletionLedger);
  const pending = await ledger.find({
    where: { protectedAt: IsNull() },
    order: { sequence: "ASC" },
    take: 20,
  });
  if (pending.length === 0) return;
  await verifyMount(directory);
  for (const { id, sequence, accountId, state, dueAt, occurredAt } of pending) {
    await appendRecoveryFile(directory, `owner-deletion-${id}.json`, {
      kind: "owner-deletion",
      sequence,
      accountId,
      state,
      dueAt,
      at: occurredAt,
    });
    await ledger.update(
      { id, protectedAt: IsNull() },
      { protectedAt: new Date() },
    );
  }
}
