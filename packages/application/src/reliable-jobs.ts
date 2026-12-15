export type OperationStatus = "pending" | "running" | "succeeded" | "uncertain";

export interface DispatchStore {
  pendingDispatches(limit: number): Promise<readonly string[]>;
  recordDispatch(operationId: string): Promise<void>;
}

export interface OperationStore {
  claim(operationId: string, startedAt: Date): Promise<boolean>;
  finish(
    operationId: string,
    status: "succeeded" | "uncertain",
  ): Promise<boolean>;
}

export interface OperationQueue {
  enqueue(operationId: string): Promise<void>;
}

export async function dispatchPending(
  store: DispatchStore,
  queue: OperationQueue,
  limit: number,
): Promise<number> {
  let dispatched = 0;
  for (const id of await store.pendingDispatches(limit)) {
    await queue.enqueue(id);
    await store.recordDispatch(id);
    dispatched++;
  }
  return dispatched;
}

export async function executeClaimed(
  store: OperationStore,
  operationId: string,
  perform: () => Promise<void>,
  startedAt: Date,
): Promise<"skipped" | "succeeded"> {
  if (!(await store.claim(operationId, startedAt))) return "skipped";
  try {
    await perform();
  } catch (error) {
    await store.finish(operationId, "uncertain");
    throw error;
  }
  if (!(await store.finish(operationId, "succeeded"))) {
    throw new Error("Operation claim was lost before its result was recorded.");
  }
  return "succeeded";
}
