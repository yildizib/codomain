export type TrafficModel = "independent" | "pool" | "hybrid";
export type TrafficSurface = "live" | "preview" | "draft";
export const defaultSiteTrafficBytes = 10_000_000_000n;

export function utcTrafficMonth(now: Date): string {
  return now.toISOString().slice(0, 7);
}

export function nextUtcTrafficMonth(now: Date): string {
  const next = new Date(now);
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return utcTrafficMonth(next);
}

export function trafficIsExhausted(
  policy: { model: TrafficModel; siteLimit: bigint; poolLimit: bigint | null },
  usage: {
    siteBytes: bigint;
    accountBytes: bigint;
    siteTopUp: bigint;
    accountTopUp: bigint;
  },
) {
  const siteExhausted = usage.siteBytes >= policy.siteLimit + usage.siteTopUp;
  if (policy.model === "independent") return siteExhausted;
  if (policy.poolLimit === null)
    throw new Error("Traffic pool limit is missing.");
  const poolExhausted =
    usage.accountBytes >= policy.poolLimit + usage.accountTopUp;
  return poolExhausted || (policy.model === "hybrid" && siteExhausted);
}
