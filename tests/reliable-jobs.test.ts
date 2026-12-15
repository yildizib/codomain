import { expect, it, vi } from "vitest";
import {
  dispatchPending,
  executeClaimed,
} from "../packages/application/src/reliable-jobs";

it("records dispatch only after the queue accepts the stable operation ID", async () => {
  const store = {
    pendingDispatches: vi.fn().mockResolvedValue(["first", "second"]),
    recordDispatch: vi.fn().mockResolvedValue(undefined),
  };
  const queue = {
    enqueue: vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("offline")),
  };
  await expect(dispatchPending(store, queue, 2)).rejects.toThrow("offline");
  expect(queue.enqueue.mock.calls).toEqual([["first"], ["second"]]);
  expect(store.recordDispatch).toHaveBeenCalledExactlyOnceWith("first");
  expect(queue.enqueue).toHaveBeenCalledBefore(store.recordDispatch);
  queue.enqueue.mockResolvedValue(undefined);
  store.pendingDispatches.mockResolvedValue(["second"]);
  await expect(dispatchPending(store, queue, 2)).resolves.toBe(1);
  expect(store.recordDispatch).toHaveBeenLastCalledWith("second");
});

it("does not repeat an effect when its operation cannot be claimed", async () => {
  const store = { claim: vi.fn().mockResolvedValue(false), finish: vi.fn() };
  const effect = vi.fn();
  await expect(executeClaimed(store, "id", effect, new Date(0))).resolves.toBe(
    "skipped",
  );
  expect(effect).not.toHaveBeenCalled();
  expect(store.finish).not.toHaveBeenCalled();
});

it("persists a successful outcome after the effect and before returning", async () => {
  const store = {
    claim: vi.fn().mockResolvedValue(true),
    finish: vi.fn().mockResolvedValue(true),
  };
  const effect = vi.fn().mockResolvedValue(undefined);
  await expect(executeClaimed(store, "id", effect, new Date(0))).resolves.toBe(
    "succeeded",
  );
  expect(effect).toHaveBeenCalledBefore(store.finish);
  expect(store.finish).toHaveBeenCalledExactlyOnceWith("id", "succeeded");
});

it("records an uncertain outcome when the effect could have happened", async () => {
  const store = {
    claim: vi.fn().mockResolvedValue(true),
    finish: vi.fn().mockResolvedValue(true),
  };
  await expect(
    executeClaimed(
      store,
      "id",
      vi.fn().mockRejectedValue(new Error("connection lost")),
      new Date(0),
    ),
  ).rejects.toThrow("connection lost");
  expect(store.finish).toHaveBeenCalledExactlyOnceWith("id", "uncertain");
});

it("does not acknowledge a successful outcome after losing its claim", async () => {
  const store = {
    claim: vi.fn().mockResolvedValue(true),
    finish: vi.fn().mockResolvedValue(false),
  };
  await expect(
    executeClaimed(store, "id", async () => {}, new Date(0)),
  ).rejects.toThrow("Operation claim was lost");
});
