import { EntitySchema, IsNull, type EntityManager } from "typeorm";
import type { RecoveryRecordWriter } from "./recovery-ledger-copies.js";

interface VersionDeletion {
  accountId: string;
  siteId: string;
  versionId: string;
  versionNumber: number;
  requestedAt: Date;
  protectedAt: Date | null;
}

export const versionDeletionLedger = new EntitySchema<VersionDeletion>({
  name: "VersionDeletionLedger",
  tableName: "operations_version_deletion",
  columns: {
    versionId: { name: "version_id", type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    siteId: { name: "site_id", type: "uuid" },
    versionNumber: { name: "version_number", type: "integer" },
    requestedAt: { name: "requested_at", type: "timestamptz" },
    protectedAt: { name: "protected_at", type: "timestamptz", nullable: true },
  },
});

export function hasVersionDeletion(manager: EntityManager, versionId: string) {
  return manager.getRepository(versionDeletionLedger).existsBy({ versionId });
}

export async function recordPendingVersionDeletions(
  manager: EntityManager,
  owner: { accountId: string; siteId: string },
  versions: readonly { id: string; number: number }[],
  requestedAt: Date,
) {
  await manager.getRepository(versionDeletionLedger).insert(
    versions.map(({ id, number }) => ({
      ...owner,
      versionId: id,
      versionNumber: number,
      requestedAt,
    })),
  );
}

export async function protectPendingVersionDeletions(
  manager: EntityManager,
  directory: string,
  write: RecoveryRecordWriter,
  release: (
    transaction: EntityManager,
    owner: { accountId: string; siteId: string },
    id: string,
  ) => Promise<void>,
) {
  const pending = await manager.getRepository(versionDeletionLedger).find({
    where: { protectedAt: IsNull() },
    order: { requestedAt: "ASC", versionId: "ASC" },
    take: 20,
  });
  for (const entry of pending) {
    const { accountId, siteId, versionId, versionNumber, requestedAt } = entry;
    await write(directory, `version-${versionId}.json`, {
      kind: "version",
      accountId,
      siteId,
      versionId,
      versionNumber,
      at: requestedAt,
    });
    await manager.transaction(async (transaction) => {
      const ledger = transaction.getRepository(versionDeletionLedger);
      const protective = await ledger.findOne({
        where: { versionId, protectedAt: IsNull() },
        lock: { mode: "pessimistic_write" },
      });
      if (!protective) return;
      await release(transaction, { accountId, siteId }, versionId);
      await ledger.update({ versionId }, { protectedAt: new Date() });
    });
  }
}
