import { expect, it, vi } from "vitest";
import { newlyReachedTrafficThresholds } from "../modules/usage/src/domain/traffic-thresholds";
import { TrafficNotice1765756806690 } from "../modules/usage/src/infrastructure/migrations/1765756806690-traffic-notice";

it.each([
  [79n, 100n, 0, []],
  [80n, 100n, 0, [80]],
  [89n, 100n, 80, []],
  [90n, 100n, 80, [90]],
  [100n, 100n, 90, [100]],
  [101n, 100n, 0, [80, 90, 100]],
  [100n, 150n, 100, []],
  [149n, 150n, 100, []],
  [0n, 0n, 0, [100]],
  [72_057_594_037_927_944n, 90_071_992_547_409_931n, 0, []],
  [72_057_594_037_927_945n, 90_071_992_547_409_931n, 0, [80]],
] as const)(
  "detects crossed thresholds without rounding (%s/%s, notified through %s)",
  (used, limit, notifiedThrough, expected) => {
    expect(newlyReachedTrafficThresholds(used, limit, notifiedThrough)).toEqual(
      expected,
    );
  },
);

it("adds nullable receipt limits without overwriting historical receipts and guards notice history", async () => {
  const migration = new TrafficNotice1765756806690();
  const exists = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  const addColumns = vi.fn();
  const dropTable = vi.fn();
  const runner = {
    manager: { getRepository: () => ({ exists }) },
    addColumn: vi.fn(),
    addColumns,
    createTable: vi.fn(),
    dropTable,
    dropColumns: vi.fn(),
    dropColumn: vi.fn(),
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(addColumns).toHaveBeenCalledWith("usage_traffic_transfer", [
    expect.objectContaining({ name: "notice_site_limit", isNullable: true }),
    expect.objectContaining({ name: "notice_pool_limit", isNullable: true }),
  ]);
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropTable).toHaveBeenCalledWith("usage_traffic_notice");
});
