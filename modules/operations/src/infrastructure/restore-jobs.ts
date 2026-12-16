import { In, IsNull, type EntityManager } from "typeorm";
import { criticalDispatch, criticalOperation } from "./critical-job-schema.js";
import { mcpOperations } from "./mcp-operation.js";
import { ownerExports } from "./owner-export.js";

export async function holdRestoredOperations(
  manager: EntityManager,
  now: Date,
) {
  await manager
    .getRepository(criticalOperation)
    .update({ status: In(["pending", "running"]) }, { status: "uncertain" });
  await manager
    .getRepository(criticalDispatch)
    .delete({ dispatchedAt: IsNull() });
  await manager.getRepository(mcpOperations).update(
    { status: In(["pending", "running"]) },
    {
      status: "failed",
      cancellable: false,
      result: JSON.stringify({ status: "stale" }),
      updatedAt: now,
      expiresAt: new Date(now.getTime() + 86_400_000),
    },
  );
  await manager
    .getRepository(ownerExports)
    .update(
      { status: In(["queued", "ready"]) },
      { status: "expired", archiveId: null, readyMailId: null },
    );
}
