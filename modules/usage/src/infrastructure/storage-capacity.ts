import { EntitySchema, type EntityManager } from "typeorm";
import { lockAccountCapacity } from "./site-capacity.js";

const defaultAccountStorageBytes = 1_000_000_000;
const platformOwnerId = "00000000-0000-0000-0000-000000000000";

export interface StorageLimitRow {
  scope: "account" | "site" | "platform";
  ownerId: string;
  bytes: number;
}

export const storageLimits = new EntitySchema<StorageLimitRow>({
  name: "StorageLimit",
  tableName: "usage_storage_limit",
  columns: {
    scope: { type: "varchar", primary: true },
    ownerId: { name: "owner_id", type: "uuid", primary: true },
    bytes: {
      type: "bigint",
      transformer: { to: (value: number) => value, from: Number },
    },
  },
});

export async function lockStorageCapacity(
  manager: EntityManager,
  accountId: string,
  siteId: string,
) {
  await lockAccountCapacity(manager, accountId);
  return readStorageLimits(manager, accountId, siteId);
}

export async function resolveStorageLimits(
  manager: EntityManager,
  accountId: string,
  siteId: string | null,
) {
  const limits = manager.getRepository(storageLimits);
  const account = await limits.findOneBy({
    scope: "account",
    ownerId: accountId,
  });
  const site =
    siteId && (await limits.findOneBy({ scope: "site", ownerId: siteId }));
  const platform = account
    ? undefined
    : await limits.findOneBy({ scope: "platform", ownerId: platformOwnerId });
  return {
    accountBytes:
      account?.bytes ?? platform?.bytes ?? defaultAccountStorageBytes,
    accountSource: account ? ("account" as const) : ("default" as const),
    siteBytes: site ? site.bytes : null,
  };
}

export async function readStorageLimits(
  manager: EntityManager,
  accountId: string,
  siteId: string | null,
) {
  const { accountBytes, siteBytes } = await resolveStorageLimits(
    manager,
    accountId,
    siteId,
  );
  return { accountBytes, siteBytes };
}

export async function saveAccountStorageLimit(
  manager: EntityManager,
  accountId: string | null,
  value: number | null,
) {
  const scope = accountId ? "account" : "platform";
  const ownerId = accountId ?? platformOwnerId;
  const repository = manager.getRepository(storageLimits);
  if (value === null) await repository.delete({ scope, ownerId });
  else
    await repository.upsert({ scope, ownerId, bytes: value }, [
      "scope",
      "ownerId",
    ]);
}
