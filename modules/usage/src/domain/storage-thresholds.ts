import { trafficThresholds } from "./traffic-thresholds.js";

export function crossedStorageThresholds(
  before: number,
  after: number,
  limit: number,
) {
  if (after <= before || limit <= 0) return [];
  return trafficThresholds.filter((threshold) => {
    const boundary = BigInt(limit) * BigInt(threshold);
    return BigInt(before) * 100n < boundary && BigInt(after) * 100n >= boundary;
  });
}
