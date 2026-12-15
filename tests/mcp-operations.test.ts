import type { EntityManager } from "../modules/operations/node_modules/typeorm";
import { expect, it, vi } from "vitest";
import {
  PostgresMcpOperations,
  pruneMcpOperations,
} from "../modules/operations/src/infrastructure/mcp-operation";
import { McpOperations1765756806550 } from "../modules/operations/src/infrastructure/migrations/1765756806550-mcp-operations";
import { RedisMcpAdmission } from "../modules/usage/src/infrastructure/mcp-admission";
import { lockActiveMcpCredential } from "../modules/identity/src/infrastructure/mcp-credential";
import { readPlatformAddresses } from "../modules/sites/src/infrastructure/site-commands";

it("scopes operation receipts and progress, preserves a replay, and cancels only pending work", async () => {
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const key = crypto.randomUUID();
  const fingerprint = "a".repeat(64);
  let stored: Record<string, unknown> | undefined;
  const builder = {
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockImplementation((value) => {
      stored ??= {
        ...value,
        expiresAt: null,
        result: null,
        cancellable: false,
        progress: 0,
      };
      return builder;
    }),
    orIgnore: vi.fn().mockReturnThis(),
    execute: vi.fn(),
  };
  const records = {
    createQueryBuilder: () => builder,
    findOneOrFail: vi.fn().mockImplementation(async () => stored),
    update: vi.fn().mockImplementation(async (_id, update) => {
      stored = { ...stored, ...update };
    }),
    findOneBy: vi.fn().mockImplementation(async () => stored),
    findOne: vi.fn().mockImplementation(async () => stored),
    find: vi.fn().mockImplementation(async () => [stored]),
    existsBy: vi
      .fn()
      .mockImplementation(async ({ status }) => stored?.status === status),
    delete: vi.fn(),
  };
  const manager = {
    getRepository: () => records,
    transaction: (run: (value: unknown) => unknown) => run(manager),
  } as unknown as EntityManager;
  const operations = new PostgresMcpOperations(manager);
  const execute = vi.fn().mockResolvedValue({ status: "created" });
  const authorize = vi.fn().mockResolvedValue(true);
  const call = (hash: string) =>
    operations.run(actor, key, hash, "site_create", execute, authorize);
  const first = await call(fingerprint);
  expect(first.status).toBe("result");
  if (first.status !== "result") throw new Error("Expected result");
  const id = first.operation.operationId;
  expect(first.operation).toMatchObject({
    status: "completed",
    progress: 100,
    result: { status: "created" },
  });
  expect(await call(fingerprint)).toEqual(first);
  expect(execute).toHaveBeenCalledOnce();
  expect(await call("b".repeat(64))).toEqual({ status: "conflict" });
  authorize.mockResolvedValueOnce(false);
  expect(await call(fingerprint)).toEqual({ status: "not-found" });
  expect(await operations.read(actor, id)).toMatchObject({
    status: "completed",
  });
  expect(records.findOneBy).toHaveBeenCalledWith({ ...actor, id });
  records.findOneBy.mockResolvedValueOnce(null);
  expect(await operations.read(actor, id)).toEqual({ status: "not-found" });
  expect(await operations.cancel(actor, id, authorize)).toEqual({
    status: "not-cancellable",
  });
  expect(await operations.listForOwner(actor.accountId)).toEqual([
    {
      operationId: id,
      tool: "site_create",
      status: "completed",
      progress: 100,
      updatedAt: expect.any(String),
    },
  ]);
  stored = {
    ...stored,
    status: "pending",
    progress: 0,
    cancellable: true,
    expiresAt: null,
    result: null,
  };
  expect(await operations.cancel(actor, id, authorize)).toMatchObject({
    status: "cancelled",
    cancellable: false,
  });
  expect(await operations.cancel(actor, id, authorize)).toMatchObject({
    status: "cancelled",
  });
  stored = { ...stored, expiresAt: new Date(0) };
  expect(await operations.read(actor, id)).toEqual({ status: "not-found" });
  expect(await operations.cancel(actor, id, authorize)).toEqual({
    status: "not-found",
  });
  const next = await call(fingerprint);
  expect(next.status === "result" && next.operation.operationId !== id).toBe(
    true,
  );
  expect(execute).toHaveBeenCalledTimes(2);
  await pruneMcpOperations(manager, new Date());
  expect(records.delete).toHaveBeenCalledOnce();
  stored = undefined;
  const input = {
    status: "queued",
    siteId: crypto.randomUUID(),
    uploadId: crypto.randomUUID(),
  };
  const queued = await operations.run(
    actor,
    key,
    fingerprint,
    "upload_commit",
    async () => input,
    authorize,
    (result) => result.status === "queued",
  );
  if (queued.status !== "result") throw new Error("Expected queued upload");
  const queuedId = queued.operation.operationId;
  expect(queued.operation).toMatchObject({
    status: "pending",
    cancellable: true,
    progress: 0,
  });
  expect(await operations.pendingUploadCommits()).toEqual([
    { ...actor, id: queuedId, input },
  ]);
  const cancelUpload = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  expect(
    await operations.cancel(actor, queuedId, authorize, cancelUpload),
  ).toEqual({ status: "not-found" });
  expect(
    await operations.cancel(actor, queuedId, authorize, cancelUpload),
  ).toMatchObject({ status: "cancelled" });
  expect(cancelUpload).toHaveBeenLastCalledWith(manager, input);
  records.findOne.mockResolvedValueOnce(null);
  expect(await operations.finishUploadCommit(queuedId, vi.fn())).toBe(false);
  stored = undefined;
  const secondUpload = await operations.run(
    actor,
    crypto.randomUUID(),
    fingerprint,
    "upload_commit",
    async () => input,
    authorize,
    () => true,
  );
  if (secondUpload.status !== "result")
    throw new Error("Expected another queued upload");
  const secondId = secondUpload.operation.operationId;
  expect(await operations.startUploadCommit(secondId)).toBe(true);
  const atomicCommit = vi
    .fn()
    .mockResolvedValue({ status: "completed", result: { revision: 1 } });
  expect(await operations.finishUploadCommit(secondId, atomicCommit)).toBe(
    true,
  );
  expect(atomicCommit).toHaveBeenCalledExactlyOnceWith(manager);
  expect(await operations.read(actor, secondId)).toMatchObject({
    status: "completed",
    progress: 100,
    result: { revision: 1 },
  });
});

it("defends tool admission, checks a credential again inside mutations, and keeps platform labels shared", async () => {
  const redis = { eval: vi.fn(), zrem: vi.fn() };
  const admission = new RedisMcpAdmission(redis);
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  redis.eval.mockResolvedValueOnce([1, 0, 299]);
  expect(await admission.request(actor)).toEqual({
    allowed: true,
    remaining: 299,
  });
  expect(redis.eval.mock.calls[0]?.slice(-4)).toEqual([
    "600",
    "60000",
    "300",
    "60000",
  ]);
  redis.eval.mockResolvedValueOnce([0, 14, 0]);
  expect(await admission.creation(actor.accountId)).toEqual({
    allowed: false,
    retryAfter: 14,
    remaining: 0,
  });
  redis.eval.mockResolvedValueOnce([1, 0, 9]);
  const lease = await admission.operation(actor.accountId);
  expect("release" in lease).toBe(true);
  if ("release" in lease) await lease.release();
  expect(redis.zrem).toHaveBeenCalledExactlyOnceWith(
    `mcp:{${actor.accountId}}:active`,
    expect.any(String),
  );
  redis.eval.mockResolvedValueOnce("unexpected");
  await expect(admission.request(actor)).rejects.toThrow(
    "Invalid MCP admission response",
  );

  const findOne = vi.fn();
  const manager = {
    getRepository: () => ({ findOne }),
  } as unknown as EntityManager;
  findOne.mockResolvedValueOnce({ verifiedAt: null });
  expect(await lockActiveMcpCredential(manager, actor)).toBe(false);
  findOne
    .mockResolvedValueOnce({ verifiedAt: new Date(), deletionDueAt: null })
    .mockResolvedValueOnce({ expiresAt: new Date(0) });
  expect(await lockActiveMcpCredential(manager, actor)).toBe(false);
  findOne
    .mockResolvedValueOnce({ verifiedAt: new Date(), deletionDueAt: null })
    .mockResolvedValueOnce({ expiresAt: null });
  expect(await lockActiveMcpCredential(manager, actor)).toBe(true);
  expect(findOne).toHaveBeenLastCalledWith({
    where: { accountId: actor.accountId, id: actor.tokenId, state: "active" },
    lock: { mode: "pessimistic_read" },
  });
  expect(
    readPlatformAddresses(
      {
        CODOMAIN_SITE_SUFFIX: "EXAMPLE.TEST",
        CODOMAIN_RESERVED_SITE_LABELS: " ASSETS,Api ",
      },
      "https://console.example.test",
    ),
  ).toEqual({
    suffix: "example.test",
    labels: new Set(["panel", "assets", "api", "console"]),
  });
  expect(() =>
    readPlatformAddresses(
      { CODOMAIN_SITE_SUFFIX: "127.0.0.1" },
      "https://localhost",
    ),
  ).toThrow("Invalid platform site suffix");
  expect(() =>
    readPlatformAddresses(
      { CODOMAIN_RESERVED_SITE_LABELS: "no space" },
      "https://localhost",
    ),
  ).toThrow("Invalid reserved site label");
});

it("guards the operation migration rollback when a history exists", async () => {
  const count = vi.fn().mockResolvedValueOnce(1).mockResolvedValue(0);
  const dropTable = vi.fn();
  const runner = {
    createTable: vi.fn(),
    dropTable,
    manager: { getRepository: () => ({ count }) },
  } as unknown as Parameters<McpOperations1765756806550["up"]>[0];
  const migration = new McpOperations1765756806550();
  await migration.up(runner);
  await expect(migration.down(runner)).rejects.toThrow(
    "Refusing to discard MCP operation history",
  );
  await migration.down(runner);
  expect(dropTable).toHaveBeenCalledOnce();
});
