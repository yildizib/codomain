import type { EntityManager } from "typeorm";
import { siteActivity } from "./site-activity.js";
import { siteMutationReceipt } from "./site-mutation-receipt.js";
import { mcpOperations } from "./mcp-operation.js";
import { uploadAlerts } from "./upload-alert.js";

export async function deleteOwnerActivity(
  manager: EntityManager,
  accountId: string,
) {
  const scope = { accountId };
  const history = await manager.getRepository(siteActivity).find({
    where: scope,
    select: { siteId: true },
  });
  await manager.getRepository(siteActivity).delete(scope);
  await manager.getRepository(siteMutationReceipt).delete(scope);
  await manager.getRepository(mcpOperations).delete(scope);
  await manager.getRepository(uploadAlerts).delete(scope);
  return history.map(({ siteId }) => siteId);
}
