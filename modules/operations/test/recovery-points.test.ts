import { expect, it } from "vitest";
import {
  resolveRecoveryChain,
  selectRetainedRecoveryPoints,
  type RecoveryPoint,
} from "../src/domain/recovery-points";

function point(
  id: string,
  completedAt: string,
  parentId: string | null = null,
): RecoveryPoint {
  return {
    id,
    completedAt,
    parentId,
    release: "v1.0.0",
    schema: "schema",
    database: { sha256: "a".repeat(64), bytes: 14 },
    files: {},
  };
}

function pointsById(...points: RecoveryPoint[]) {
  return new Map(points.map((entry) => [entry.id, entry]));
}

it("resolves a full point and all later increments in dependency order", () => {
  const full = point("full", "2026-12-06T03:00:00Z");
  const daily = point("daily", "2026-12-07T03:00:00Z", full.id);
  const latest = point("latest", "2026-12-08T03:00:00Z", daily.id);
  expect(
    resolveRecoveryChain(pointsById(latest, full, daily), latest.id),
  ).toEqual([full, daily, latest]);
});

it("rejects a missing or newer ancestor and invalid timestamps", () => {
  const latest = point("latest", "2026-12-08T03:00:00Z", "full");
  expect(() => resolveRecoveryChain(pointsById(latest), "latest")).toThrow();
  const future = point("full", "2026-12-09T03:00:00Z");
  expect(() =>
    resolveRecoveryChain(pointsById(latest, future), "latest"),
  ).toThrow();
  const invalid = point("full", "invalid");
  expect(() =>
    resolveRecoveryChain(pointsById(latest, invalid), "latest"),
  ).toThrow();
});

it("keeps ancestors of retained points even when their own UTC buckets expire", () => {
  const ancestor = point("ancestor", "2026-08-02T03:00:00Z");
  const old = point("old", "2026-09-01T03:00:00Z");
  const previousMonth = point("nov", "2026-11-29T03:00:00Z");
  const previousWeek = point("prev", "2026-12-05T03:00:00Z");
  const earlierToday = point("early", "2026-12-06T03:00:00Z");
  const latest = point("latest", "2026-12-06T09:00:00Z", ancestor.id);
  const points = pointsById(
    ancestor,
    old,
    previousMonth,
    previousWeek,
    earlierToday,
    latest,
  );
  expect(
    selectRetainedRecoveryPoints(points, { daily: 1, weekly: 2, monthly: 2 }),
  ).toEqual(new Set(["ancestor", "latest", "prev", "nov"]));
});
