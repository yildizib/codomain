import { expect, it, vi } from "vitest";
import {
  streamConfirmedTraffic,
  trafficChunkBytes,
} from "../apps/api/src/confirmed-traffic-stream";
import {
  trafficIsExhausted,
  utcTrafficMonth,
} from "../modules/usage/src/domain/traffic";

async function* encodedBody() {
  yield new Uint8Array(0);
  yield new Uint8Array(trafficChunkBytes + 3);
  yield new Uint8Array(2);
}

it("writes at most one bounded encoded chunk ahead of its durable confirmation", async () => {
  const order: string[] = [];
  const total = await streamConfirmedTraffic(
    encodedBody(),
    async (data) => {
      order.push(`write ${data.byteLength}`);
    },
    async (bytes) => {
      order.push(`confirm ${bytes}`);
    },
  );
  expect(order).toEqual([
    `write ${trafficChunkBytes}`,
    `confirm ${trafficChunkBytes}`,
    "write 3",
    `confirm ${trafficChunkBytes + 3}`,
    "write 2",
    `confirm ${trafficChunkBytes + 5}`,
  ]);
  expect(total).toBe(BigInt(trafficChunkBytes + 5));
});

it("does not confirm a failed write or send more bytes after an uncertain confirmation", async () => {
  const write = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error("Closed"));
  const confirm = vi.fn().mockResolvedValue(undefined);
  await expect(
    streamConfirmedTraffic(encodedBody(), write, confirm),
  ).rejects.toThrow("Closed");
  expect(confirm.mock.calls).toEqual([[BigInt(trafficChunkBytes)]]);
  write.mockClear();
  confirm.mockRejectedValueOnce(new Error("Store unavailable"));
  await expect(
    streamConfirmedTraffic(encodedBody(), write, confirm),
  ).rejects.toThrow("Store unavailable");
  expect(write).toHaveBeenCalledTimes(1);
});

it("uses the UTC month and applies only the model's confirmed-byte caps and current top-ups", () => {
  expect(utcTrafficMonth(new Date("2027-02-01T00:15:00+02:00"))).toBe(
    "2027-01",
  );
  expect(utcTrafficMonth(new Date("2027-02-01T00:00:00Z"))).toBe("2027-02");
  const usage = {
    siteBytes: 9n,
    accountBytes: 21n,
    siteTopUp: 0n,
    accountTopUp: 0n,
  };
  const limits = { siteLimit: 10n, poolLimit: 20n };
  expect(trafficIsExhausted({ ...limits, model: "independent" }, usage)).toBe(
    false,
  );
  expect(trafficIsExhausted({ ...limits, model: "pool" }, usage)).toBe(true);
  expect(
    trafficIsExhausted(
      { ...limits, model: "hybrid" },
      { ...usage, accountTopUp: 2n },
    ),
  ).toBe(false);
  expect(
    trafficIsExhausted(
      { ...limits, model: "hybrid" },
      { ...usage, accountTopUp: 2n, siteBytes: 10n },
    ),
  ).toBe(true);
  expect(
    trafficIsExhausted(
      { ...limits, model: "independent" },
      { ...usage, siteBytes: 10n, siteTopUp: 1n },
    ),
  ).toBe(false);
  expect(() =>
    trafficIsExhausted({ ...limits, poolLimit: null, model: "pool" }, usage),
  ).toThrow("Traffic pool limit is missing.");
});
