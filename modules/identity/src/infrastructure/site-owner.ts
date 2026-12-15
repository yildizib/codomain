import type { EntityManager } from "typeorm";
import { passwordAccount } from "./account-schema.js";

export async function lockVerifiedSiteOwner(
  manager: EntityManager,
  accountId: string,
  mode: "pessimistic_read" | "pessimistic_write" = "pessimistic_read",
): Promise<boolean> {
  const owner = await manager.getRepository(passwordAccount).findOne({
    where: { id: accountId },
    select: { id: true, verifiedAt: true, deletionDueAt: true },
    lock: { mode },
  });
  return owner?.verifiedAt != null && owner.deletionDueAt === null;
}
