import { Queue, type ConnectionOptions } from "bullmq";
import type { OperationQueue } from "../application/reliable-jobs.js";

export const criticalQueueName = "critical-operations";

export interface CriticalJobPayload {
  operationId: string;
}

export class BullMqCriticalQueue implements OperationQueue {
  private readonly queue: Queue<CriticalJobPayload>;

  constructor(connection: ConnectionOptions) {
    this.queue = new Queue(criticalQueueName, { connection });
  }

  async enqueue(operationId: string): Promise<void> {
    await this.queue.add("execute", { operationId }, { jobId: operationId });
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}
