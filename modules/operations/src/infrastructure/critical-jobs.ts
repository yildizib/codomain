import type {
  DispatchStore,
  OperationStore,
} from "../application/reliable-jobs.js";
import { IsNull, LessThan, type DataSource, type EntityManager } from "typeorm";
import { criticalDispatch, criticalOperation } from "./critical-job-schema.js";

export const workerDispatchHeartbeat = "codomain:worker:critical-dispatch";

export async function criticalJobsNeedAttention(
  manager: EntityManager,
  now: Date,
) {
  const [uncertain, stalled] = await Promise.all([
    manager.getRepository(criticalOperation).existsBy({ status: "uncertain" }),
    manager.getRepository(criticalDispatch).existsBy({
      dispatchedAt: IsNull(),
      createdAt: LessThan(new Date(now.getTime() - 15 * 60_000)),
    }),
  ]);
  return uncertain || stalled;
}

export async function readCriticalJobHealth(manager: EntityManager) {
  const operations = manager.getRepository(criticalOperation);
  const [pendingDispatches, processing, uncertain] = await Promise.all([
    manager.getRepository(criticalDispatch).countBy({ dispatchedAt: IsNull() }),
    operations.countBy({ status: "running" }),
    operations.countBy({ status: "uncertain" }),
  ]);
  return { pendingDispatches, processing, uncertain };
}

export async function recordCriticalIntent(
  transaction: EntityManager,
  operationId: string,
  createdAt: Date,
): Promise<void> {
  if (!transaction.queryRunner?.isTransactionActive) {
    throw new Error(
      "Critical intent must be recorded in an active transaction.",
    );
  }
  await transaction.getRepository(criticalOperation).insert({
    id: operationId,
    status: "pending",
    startedAt: null,
  });
  await transaction.getRepository(criticalDispatch).insert({
    operationId,
    createdAt,
    dispatchedAt: null,
  });
}

export class PostgresCriticalJobs implements DispatchStore, OperationStore {
  constructor(private readonly database: DataSource) {}

  async pendingDispatches(limit: number): Promise<string[]> {
    const records = await this.database.getRepository(criticalDispatch).find({
      where: { dispatchedAt: IsNull() },
      order: { createdAt: "ASC", operationId: "ASC" },
      take: limit,
    });
    return records.map(({ operationId }) => operationId);
  }

  async recordDispatch(operationId: string): Promise<void> {
    await this.database
      .getRepository(criticalDispatch)
      .update(
        { operationId, dispatchedAt: IsNull() },
        { dispatchedAt: new Date() },
      );
  }

  async claim(operationId: string, startedAt: Date): Promise<boolean> {
    const result = await this.database
      .getRepository(criticalOperation)
      .update(
        { id: operationId, status: "pending" },
        { status: "running", startedAt },
      );
    return result.affected === 1;
  }

  async finish(
    operationId: string,
    status: "succeeded" | "uncertain",
  ): Promise<boolean> {
    const result = await this.database
      .getRepository(criticalOperation)
      .update({ id: operationId, status: "running" }, { status });
    return result.affected === 1;
  }

  async markAbandonedClaimsUncertain(cutoff: Date): Promise<number> {
    const result = await this.database
      .getRepository(criticalOperation)
      .update(
        { status: "running", startedAt: LessThan(cutoff) },
        { status: "uncertain" },
      );
    return result.affected ?? 0;
  }
}
