import { randomUUID } from "node:crypto";
import {
  EntitySchema,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThan,
  type EntityManager,
} from "typeorm";

export const mcpOperationUpdatesChannel = "operations:mcp-changed";

export interface McpOperationActor {
  accountId: string;
  tokenId: string;
}

interface McpOperationRow extends McpOperationActor {
  id: string;
  key: string;
  fingerprint: string;
  tool: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  progress: number;
  cancellable: boolean;
  result: string | null;
  expiresAt: Date | null;
  updatedAt: Date;
}

export const mcpOperations = new EntitySchema<McpOperationRow>({
  name: "McpOperation",
  tableName: "operations_mcp_operation",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    tokenId: { name: "token_id", type: "uuid" },
    key: { name: "request_key", type: "uuid" },
    fingerprint: { type: "varchar", length: 64 },
    tool: { type: "varchar", length: 40 },
    status: { type: "varchar" },
    progress: { type: "integer", default: 0 },
    cancellable: { type: "boolean", default: false },
    result: { type: "text", nullable: true },
    expiresAt: { name: "expires_at", type: "timestamptz", nullable: true },
    updatedAt: { name: "updated_at", type: "timestamptz" },
  },
  uniques: [
    {
      name: "uq_mcp_operation_actor_key",
      columns: ["accountId", "tokenId", "key"],
    },
  ],
  indices: [{ name: "ix_mcp_operation_expiry", columns: ["expiresAt"] }],
});

function deadline() {
  return new Date(Date.now() + 86_400_000);
}

function snapshot(operation: McpOperationRow) {
  return {
    operationId: operation.id,
    status: operation.status,
    progress: operation.progress,
    cancellable: operation.status === "pending" && operation.cancellable,
    ...(operation.result === null
      ? {}
      : { result: JSON.parse(operation.result) as unknown }),
  };
}

export class PostgresMcpOperations {
  constructor(private readonly database: EntityManager) {}

  run<Result>(
    actor: McpOperationActor,
    key: string,
    fingerprint: string,
    tool: string,
    execute: (manager: EntityManager) => Promise<Result>,
    authorizeReplay: (manager: EntityManager) => Promise<boolean>,
    deferred?: (result: Result) => boolean,
  ) {
    return this.database.transaction(async (manager) => {
      const records = manager.getRepository(mcpOperations);
      const selector = { ...actor, key };
      const id = randomUUID();
      await records
        .createQueryBuilder()
        .insert()
        .values({
          ...selector,
          id,
          fingerprint,
          tool,
          status: "pending",
          updatedAt: new Date(),
        })
        .orIgnore()
        .execute();
      const row = await records.findOneOrFail({
        where: selector,
        lock: { mode: "pessimistic_write" },
      });
      if (row.id !== id && (!row.expiresAt || row.expiresAt > new Date())) {
        if (!(await authorizeReplay(manager)))
          return { status: "not-found" } as const;
        if (row.fingerprint !== fingerprint)
          return { status: "conflict" } as const;
        return { status: "result", operation: snapshot(row) } as const;
      }
      const result = await execute(manager);
      const pending = deferred?.(result) === true;
      const saved = {
        ...row,
        id,
        fingerprint,
        tool,
        status: pending ? ("pending" as const) : ("completed" as const),
        progress: pending ? 0 : 100,
        cancellable: pending,
        result: JSON.stringify(result),
        expiresAt: pending ? null : deadline(),
        updatedAt: new Date(),
      };
      await records.update({ id: row.id }, saved);
      return { status: "result", operation: snapshot(saved) } as const;
    });
  }

  async pendingUploadCommits() {
    const rows = await this.database.getRepository(mcpOperations).find({
      where: { tool: "upload_commit", status: In(["pending", "running"]) },
      order: { updatedAt: "ASC", id: "ASC" },
      take: 10,
    });
    return rows.map(({ id, accountId, tokenId, result }) => ({
      id,
      accountId,
      tokenId,
      input: result === null ? null : (JSON.parse(result) as unknown),
    }));
  }

  async startUploadCommit(id: string) {
    const operations = this.database.getRepository(mcpOperations);
    await operations.update(
      { id, tool: "upload_commit", status: In(["pending", "running"]) },
      { status: "running", progress: 50, updatedAt: new Date() },
    );
    return operations.existsBy({
      id,
      tool: "upload_commit",
      status: "running",
    });
  }

  finishUploadCommit(
    id: string,
    execute: (manager: EntityManager) => Promise<{
      status: "completed" | "failed";
      result: object;
    }>,
  ) {
    return this.database.transaction(async (manager) => {
      const operations = manager.getRepository(mcpOperations);
      const operation = await operations.findOne({
        where: { id, tool: "upload_commit", status: "running" },
        lock: { mode: "pessimistic_write" },
      });
      if (!operation) return false;
      const { status, result } = await execute(manager);
      await operations.update(
        { id },
        {
          status,
          result: JSON.stringify(result),
          progress: 100,
          cancellable: false,
          expiresAt: deadline(),
          updatedAt: new Date(),
        },
      );
      return true;
    });
  }

  async read(actor: McpOperationActor, id: string) {
    const row = await this.database
      .getRepository(mcpOperations)
      .findOneBy({ ...actor, id });
    if (!row || (row.expiresAt && row.expiresAt <= new Date()))
      return { status: "not-found" } as const;
    return snapshot(row);
  }

  async listForOwner(accountId: string) {
    const rows = await this.database.getRepository(mcpOperations).find({
      where: [
        { accountId, expiresAt: IsNull() },
        { accountId, expiresAt: MoreThan(new Date()) },
      ],
      order: { updatedAt: "DESC", id: "ASC" },
      take: 20,
    });
    return rows.map(({ id, tool, status, progress, updatedAt }) => ({
      operationId: id,
      tool,
      status,
      progress,
      updatedAt: updatedAt.toISOString(),
    }));
  }

  cancel(
    actor: McpOperationActor,
    id: string,
    authorize: (manager: EntityManager) => Promise<boolean>,
    cancelUpload?: (manager: EntityManager, input: unknown) => Promise<boolean>,
  ) {
    return this.database.transaction(async (manager) => {
      const records = manager.getRepository(mcpOperations);
      const row = await records.findOne({
        where: { ...actor, id },
        lock: { mode: "pessimistic_write" },
      });
      if (!row || (row.expiresAt && row.expiresAt <= new Date()))
        return { status: "not-found" } as const;
      const pendingUpload =
        row.tool === "upload_commit" &&
        row.status === "pending" &&
        row.cancellable &&
        row.result !== null;
      const authorized =
        pendingUpload && cancelUpload
          ? await cancelUpload(manager, JSON.parse(row.result!) as unknown)
          : await authorize(manager);
      if (!authorized) return { status: "not-found" } as const;
      if (row.status === "cancelled") return snapshot(row);
      if (row.status !== "pending" || !row.cancellable)
        return { status: "not-cancellable" } as const;
      await records.update(
        { id },
        { status: "cancelled", expiresAt: deadline(), updatedAt: new Date() },
      );
      return snapshot({ ...row, status: "cancelled" });
    });
  }
}

export async function pruneMcpOperations(manager: EntityManager, now: Date) {
  await manager
    .getRepository(mcpOperations)
    .delete({ expiresAt: LessThanOrEqual(now) });
}
