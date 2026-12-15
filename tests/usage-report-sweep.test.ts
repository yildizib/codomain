import { afterEach, expect, it, vi } from "vitest";
import { UsageReportSweep } from "../apps/worker/src/usage-report-sweep";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("refreshes on startup and the next UTC quarter, retries failures, and stops", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-02-01T04:12:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const refresh = vi.fn().mockResolvedValue(true);
  const worker = new UsageReportSweep(refresh);
  refresh.mockRejectedValueOnce(new Error("database unavailable"));
  worker.onModuleInit();
  await vi.advanceTimersToNextTimerAsync();
  expect(refresh).toHaveBeenLastCalledWith(new Date("2027-02-01T04:12:00Z"));
  await vi.advanceTimersToNextTimerAsync();
  expect(refresh).toHaveBeenLastCalledWith(new Date("2027-02-01T04:12:10Z"));
  await vi.advanceTimersToNextTimerAsync();
  expect(refresh).toHaveBeenLastCalledWith(new Date("2027-02-01T04:15:00Z"));
  await worker.onModuleDestroy();
  await vi.advanceTimersByTimeAsync(900_000);
  expect(refresh).toHaveBeenCalledTimes(3);
});
