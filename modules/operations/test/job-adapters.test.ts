import { expect, it, vi } from "vitest";
import type { DataSource, EntityManager, QueryRunner } from "typeorm";
import { BullMqCriticalQueue } from "../src/infrastructure/bullmq-critical-queue";
import {
  PostgresCriticalJobs,
  recordCriticalIntent,
} from "../src/infrastructure/critical-jobs";
import { CriticalJobs1765756800000 } from "../src/infrastructure/migrations/1765756800000-critical-jobs";

const queue = vi.hoisted(() => ({
  add: vi.fn(),
  close: vi.fn(),
}));

vi.mock("bullmq", () => ({
  Queue: class {
    add = queue.add;
    close = queue.close;
  },
}));

it("uses the same BullMQ job ID as the durable operation", async () => {
  const broker = new BullMqCriticalQueue({ host: "redis" });
  await broker.enqueue("durable-id");
  expect(queue.add).toHaveBeenCalledWith(
    "execute",
    { operationId: "durable-id" },
    { jobId: "durable-id" },
  );
  await broker.close();
  expect(queue.close).toHaveBeenCalledOnce();
});

it("requires an open transaction before writing operation and dispatch records", async () => {
  const insert = vi.fn();
  const manager = {
    queryRunner: { isTransactionActive: false },
    getRepository: vi.fn(() => ({ insert })),
  };
  await expect(
    recordCriticalIntent(
      manager as unknown as EntityManager,
      "id",
      new Date(0),
    ),
  ).rejects.toThrow("active transaction");
  expect(insert).not.toHaveBeenCalled();
  manager.queryRunner.isTransactionActive = true;
  await recordCriticalIntent(
    manager as unknown as EntityManager,
    "id",
    new Date(0),
  );
  expect(insert).toHaveBeenNthCalledWith(1, {
    id: "id",
    status: "pending",
    startedAt: null,
  });
  expect(insert).toHaveBeenNthCalledWith(2, {
    operationId: "id",
    createdAt: new Date(0),
    dispatchedAt: null,
  });
});

it("scopes every state transition to its expected prior state", async () => {
  const repository = {
    find: vi.fn().mockResolvedValue([{ operationId: "id" }]),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const store = new PostgresCriticalJobs({
    getRepository: () => repository,
  } as unknown as DataSource);
  const now = new Date(0);
  await expect(store.pendingDispatches(1)).resolves.toEqual(["id"]);
  expect(repository.find).toHaveBeenCalledWith(
    expect.objectContaining({ take: 1 }),
  );
  await store.recordDispatch("id");
  expect(repository.update).toHaveBeenLastCalledWith(
    { operationId: "id", dispatchedAt: expect.anything() },
    { dispatchedAt: expect.any(Date) },
  );
  await expect(store.claim("id", now)).resolves.toBe(true);
  expect(repository.update).toHaveBeenLastCalledWith(
    { id: "id", status: "pending" },
    { status: "running", startedAt: now },
  );
  await expect(store.finish("id", "succeeded")).resolves.toBe(true);
  expect(repository.update).toHaveBeenLastCalledWith(
    { id: "id", status: "running" },
    { status: "succeeded" },
  );
  await expect(store.markAbandonedClaimsUncertain(now)).resolves.toBe(1);
  expect(repository.update).toHaveBeenLastCalledWith(
    { status: "running", startedAt: expect.anything() },
    { status: "uncertain" },
  );
});

it("relates dispatch rows to operations and refuses rollback with durable records", async () => {
  const count = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(0);
  const runner = {
    createTable: vi.fn(),
    dropTable: vi.fn(),
    manager: { getRepository: () => ({ count }) },
  };
  const migration = new CriticalJobs1765756800000();
  await migration.up(runner as unknown as QueryRunner);
  expect(runner.createTable).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({ name: "critical_operation" }),
  );
  expect(runner.createTable).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({
      name: "critical_dispatch",
      foreignKeys: [
        expect.objectContaining({ referencedTableName: "critical_operation" }),
      ],
    }),
  );
  await expect(
    migration.down(runner as unknown as QueryRunner),
  ).rejects.toThrow("Refusing to drop");
  expect(runner.dropTable).not.toHaveBeenCalled();
  await migration.down(runner as unknown as QueryRunner);
  expect(runner.dropTable.mock.calls).toEqual([
    ["critical_dispatch"],
    ["critical_operation"],
  ]);
});
