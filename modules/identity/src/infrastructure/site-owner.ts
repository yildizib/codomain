import type { EntityManager } from "typeorm";
import { passwordAccount } from "./account-schema.js";

export async function lockVerifiedSiteOwner(
  manager: EntityManager,
  accountId: string,
): Promise<boolean> {
  const owner = await manager.getRepository(passwordAccount).findOne({
    where: { id: accountId },
    select: { id: true, verifiedAt: true },
    lock: { mode: "pessimistic_read" },
  });
  return owner?.verifiedAt != null;
}
