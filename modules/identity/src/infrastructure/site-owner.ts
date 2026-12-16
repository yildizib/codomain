import { IsNull, Not, type EntityManager } from "typeorm";
import { passwordAccount } from "./account-schema.js";

export function isOwnerSuspended(
  owner: {
    suspendedAt?: Date | null;
    suspensionEndsAt?: Date | null;
    suspensionCleanupPending?: boolean;
  },
  now = new Date(),
) {
  return Boolean(
    owner.suspensionCleanupPending ||
    (owner.suspendedAt &&
      (!owner.suspensionEndsAt || owner.suspensionEndsAt > now)),
  );
}

export async function lockVerifiedOwnerForSuspension(
  manager: EntityManager,
  accountId: string,
) {
  const owner = await manager.getRepository(passwordAccount).findOne({
    where: { id: accountId },
    select: {
      id: true,
      sessionVersion: true,
      verifiedAt: true,
      deletionStartedAt: true,
      suspendedAt: true,
      suspensionEndsAt: true,
      suspensionCleanupPending: true,
    },
    lock: { mode: "pessimistic_write" },
  });
  return owner?.verifiedAt && !owner.deletionStartedAt ? owner : undefined;
}

export function existsVerifiedOwner(manager: EntityManager, accountId: string) {
  return manager.getRepository(passwordAccount).existsBy({
    id: accountId,
    verifiedAt: Not(IsNull()),
    deletionStartedAt: IsNull(),
  });
}

export function saveOwnerSuspension(
  manager: EntityManager,
  accountId: string,
  suspendedAt: Date | null,
  suspensionEndsAt: Date | null,
) {
  return manager.getRepository(passwordAccount).update(accountId, {
    suspendedAt,
    suspensionEndsAt,
    ...(suspendedAt && { suspensionCleanupPending: true }),
  });
}

export function pendingOwnerSuspensionCleanup(manager: EntityManager) {
  return manager.getRepository(passwordAccount).find({
    where: { suspensionCleanupPending: true, deletionStartedAt: IsNull() },
    select: { id: true },
    order: { id: "ASC" },
    take: 20,
  });
}

export function finishOwnerSuspensionCleanup(
  manager: EntityManager,
  accountId: string,
) {
  return manager
    .getRepository(passwordAccount)
    .update(accountId, { suspensionCleanupPending: false });
}

export async function lockVerifiedSiteOwner(
  manager: EntityManager,
  accountId: string,
  mode: "pessimistic_read" | "pessimistic_write" = "pessimistic_read",
): Promise<boolean> {
  return (await lockSiteOwnerAccess(manager, accountId, mode)) === "available";
}

export async function lockSiteOwnerAccess(
  manager: EntityManager,
  accountId: string,
  mode: "pessimistic_read" | "pessimistic_write" = "pessimistic_read",
) {
  const owner = await manager.getRepository(passwordAccount).findOne({
    where: { id: accountId },
    select: {
      id: true,
      verifiedAt: true,
      deletionDueAt: true,
      suspendedAt: true,
      suspensionEndsAt: true,
      suspensionCleanupPending: true,
    },
    lock: { mode },
  });
  if (!owner?.verifiedAt) return "missing";
  if (owner.deletionDueAt !== null) return "deletion-pending";
  return isOwnerSuspended(owner) ? "restricted" : "available";
}
