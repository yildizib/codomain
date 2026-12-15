import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import "reflect-metadata";
import { BullModule, Processor, WorkerHost } from "@nestjs/bullmq";
import { Module, type INestApplicationContext } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Queue, QueueEvents, type Job } from "bullmq";
import { Redis } from "ioredis";
import { dispatchPending, executeClaimed } from "@codomain/application";
import {
  BullMqCriticalQueue,
  criticalQueueName,
  type CriticalJobPayload,
} from "@codomain/infrastructure/critical-queue";
import {
  PostgresCriticalJobs,
  recordCriticalIntent,
} from "@codomain/infrastructure/critical-jobs";
import { criticalOperation } from "@codomain/infrastructure/critical-job-schema";
import { createLocalDataSource } from "@codomain/infrastructure/database";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against disposable integration services.");
}

const connection = { host: "redis", maxRetriesPerRequest: null };
const database = createLocalDataSource(process.env);
const queue = new BullMqCriticalQueue(connection);
const broker = new Queue<CriticalJobPayload>(criticalQueueName, { connection });
const events = new QueueEvents(criticalQueueName, { connection });
const store = new PostgresCriticalJobs(database);
const redis = new Redis({ host: "redis", maxRetriesPerRequest: 1 });
let worker: INestApplicationContext | undefined;
const restartOperation = "7095e15d-afe1-4af5-b1c2-d36145bc8089";

async function verifyInterruptions(): Promise<void> {
  const committed = randomUUID();
  const rolledBack = randomUUID();
  const now = new Date();
  await assert.rejects(
    database.transaction(async (manager) => {
      await recordCriticalIntent(manager, rolledBack, now);
      throw new Error("rollback fixture");
    }),
    /rollback fixture/,
  );
  assert.equal(
    await database
      .getRepository(criticalOperation)
      .existsBy({ id: rolledBack }),
    false,
  );
  await assert.rejects(
    recordCriticalIntent(database.manager, committed, now),
    /active transaction/,
  );

  await database.transaction((manager) =>
    recordCriticalIntent(manager, committed, now),
  );
  assert.deepEqual(await store.pendingDispatches(10), [committed]);
  await assert.rejects(
    dispatchPending(
      store,
      {
        enqueue: async () => {
          throw new Error("before enqueue");
        },
      },
      10,
    ),
    /before enqueue/,
  );
  assert.ok(!(await broker.getJob(committed)));
  assert.deepEqual(await store.pendingDispatches(10), [committed]);

  await assert.rejects(
    dispatchPending(
      store,
      {
        enqueue: async (id) => {
          await queue.enqueue(id);
          throw new Error("after enqueue");
        },
      },
      10,
    ),
    /after enqueue/,
  );
  assert.deepEqual(await store.pendingDispatches(10), [committed]);
  assert.equal(await dispatchPending(store, queue, 10), 1);
  assert.equal(await broker.getWaitingCount(), 1);
  assert.deepEqual(await store.pendingDispatches(10), []);
  console.log(
    "PASS: transactional rollback and interrupted dispatch converge on one job",
  );

  const abandoned = randomUUID();
  await database.transaction((manager) =>
    recordCriticalIntent(manager, abandoned, now),
  );
  const claims = await Promise.all([
    store.claim(abandoned, new Date(0)),
    new PostgresCriticalJobs(database).claim(abandoned, new Date(0)),
  ]);
  assert.equal(claims.filter(Boolean).length, 1);
  await redis.incr(`fixture:${abandoned}`);
  assert.equal(await store.markAbandonedClaimsUncertain(now), 1);
  await dispatchPending(store, queue, 10);

  class FixtureProcessor extends WorkerHost {
    async process({
      data,
    }: Job<CriticalJobPayload>): Promise<"skipped" | "succeeded"> {
      return executeClaimed(
        store,
        data.operationId,
        async () => {
          await redis.incr(`fixture:${data.operationId}`);
        },
        new Date(),
      );
    }
  }
  Processor(criticalQueueName)(FixtureProcessor);
  class FixtureWorkerModule {}
  Module({
    imports: [
      BullModule.forRoot({ connection }),
      BullModule.registerQueue({ name: criticalQueueName }),
    ],
    providers: [FixtureProcessor],
  })(FixtureWorkerModule);
  worker = await NestFactory.createApplicationContext(FixtureWorkerModule, {
    abortOnError: false,
    logger: false,
  });
  const first = await broker.getJob(committed);
  const second = await broker.getJob(abandoned);
  assert.ok(first && second);
  assert.equal(await first.waitUntilFinished(events, 10_000), "succeeded");
  assert.equal(await second.waitUntilFinished(events, 10_000), "skipped");
  assert.equal(await redis.get(`fixture:${committed}`), "1");
  assert.equal(await redis.get(`fixture:${abandoned}`), "1");
  assert.equal(
    (
      await database
        .getRepository(criticalOperation)
        .findOneByOrFail({ id: committed })
    ).status,
    "succeeded",
  );
  assert.equal(
    (
      await database
        .getRepository(criticalOperation)
        .findOneByOrFail({ id: abandoned })
    ).status,
    "uncertain",
  );
  console.log(
    "PASS: durable result precedes acknowledgement and uncertain external effect is not replayed",
  );
  await worker.close();
  worker = undefined;
  await database.transaction((manager) =>
    recordCriticalIntent(manager, restartOperation, new Date()),
  );
  assert.equal(await dispatchPending(store, queue, 10), 1);
}

try {
  await database.initialize();
  await database.runMigrations();
  await events.waitUntilReady();
  if (process.argv.includes("--after-restart")) {
    const pending = await broker.getJob(restartOperation);
    assert.ok(pending);
    assert.equal(await pending.getState(), "waiting");
    assert.equal(
      (
        await database
          .getRepository(criticalOperation)
          .findOneByOrFail({ id: restartOperation })
      ).status,
      "pending",
    );
    assert.equal(await dispatchPending(store, queue, 10), 0);
    console.log(
      "PASS: ordinary Redis restart retains the queue without redispatch or restore",
    );
  } else {
    await verifyInterruptions();
  }
} finally {
  try {
    await worker?.close();
  } finally {
    await Promise.allSettled([
      events.close(),
      queue.close(),
      broker.close(),
      redis.quit(),
      ...(database.isInitialized ? [database.destroy()] : []),
    ]);
  }
}
