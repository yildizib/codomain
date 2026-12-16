export interface RecoveryObject {
  sha256: string;
  bytes: number;
}

export interface RecoveryPoint {
  id: string;
  completedAt: string;
  release: string;
  schema: string;
  parentId: string | null;
  database: RecoveryObject;
  files: Readonly<Record<string, RecoveryObject>>;
}

export interface RecoveryRetention {
  daily: number;
  weekly: number;
  monthly: number;
}

export function resolveRecoveryChain(
  points: ReadonlyMap<string, RecoveryPoint>,
  pointId: string,
): RecoveryPoint[] {
  const chain: RecoveryPoint[] = [];
  const visited = new Set<string>();
  let id: string | null = pointId;
  while (id !== null) {
    const point = points.get(id);
    const child = chain.at(-1);
    const completedAt = Date.parse(point?.completedAt ?? "");
    if (
      !point ||
      point.id !== id ||
      visited.has(id) ||
      !Number.isFinite(completedAt) ||
      (child && completedAt >= Date.parse(child.completedAt))
    ) {
      throw new Error("Incomplete or invalid recovery chain.");
    }
    chain.push(point);
    visited.add(id);
    id = point.parentId;
  }
  return chain.reverse();
}

function utcWeek(date: Date) {
  const sunday = new Date(date);
  sunday.setUTCDate(sunday.getUTCDate() - sunday.getUTCDay());
  return sunday.toISOString().slice(0, 10);
}

export function selectRetainedRecoveryPoints(
  points: ReadonlyMap<string, RecoveryPoint>,
  retention: RecoveryRetention,
) {
  const retained = new Set<string>();
  const ordered = [...points.values()].sort(
    (left, right) =>
      Date.parse(right.completedAt) - Date.parse(left.completedAt) ||
      left.id.localeCompare(right.id),
  );
  const policies = [
    {
      count: retention.daily,
      bucket: (date: Date) => date.toISOString().slice(0, 10),
    },
    { count: retention.weekly, bucket: utcWeek },
    {
      count: retention.monthly,
      bucket: (date: Date) => date.toISOString().slice(0, 7),
    },
  ];
  for (const { count, bucket } of policies) {
    const selected = new Set<string>();
    for (const point of ordered) {
      if (selected.size >= count) break;
      const key = bucket(new Date(point.completedAt));
      if (selected.has(key)) continue;
      selected.add(key);
      for (const dependency of resolveRecoveryChain(points, point.id)) {
        retained.add(dependency.id);
      }
    }
  }
  return retained;
}
