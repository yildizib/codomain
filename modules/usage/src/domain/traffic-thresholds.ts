export const trafficThresholds = [80, 90, 100] as const;
export type TrafficThreshold = (typeof trafficThresholds)[number];

export function newlyReachedTrafficThresholds(
  used: bigint,
  limit: bigint,
  notifiedThrough: number,
): TrafficThreshold[] {
  return trafficThresholds.filter(
    (threshold) =>
      threshold > notifiedThrough &&
      (limit === 0n
        ? threshold === 100
        : used * 100n >= limit * BigInt(threshold)),
  );
}
