import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  resolveRecoveryChain,
  type RecoveryObject,
  type RecoveryPoint,
} from "../domain/recovery-points.js";
import { verifyRecoveryObject } from "./recovery-objects.js";
import { appendRecoveryFile } from "./site-deletion-ledger.js";

export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const digest = /^[a-f0-9]{64}$/;
export function latestRecoveryPoint(
  points: ReadonlyMap<string, RecoveryPoint>,
  cutoff = Number.POSITIVE_INFINITY,
) {
  return [...points.values()]
    .filter(({ completedAt }) => Date.parse(completedAt) <= cutoff)
    .sort(
      (left, right) =>
        Date.parse(right.completedAt) - Date.parse(left.completedAt) ||
        right.id.localeCompare(left.id),
    )[0];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isObjectReference(value: unknown): value is RecoveryObject {
  return (
    isRecord(value) &&
    typeof value.sha256 === "string" &&
    digest.test(value.sha256) &&
    typeof value.bytes === "number" &&
    Number.isSafeInteger(value.bytes) &&
    value.bytes >= 0
  );
}

function isArchivePath(path: string) {
  return (
    !/[\p{Cc}\\]/u.test(path) &&
    path
      .split("/")
      .every((segment) => segment !== "" && segment !== "." && segment !== "..")
  );
}

function parseRecoveryPoint(value: unknown): RecoveryPoint {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !uuid.test(value.id) ||
    typeof value.completedAt !== "string" ||
    !Number.isFinite(Date.parse(value.completedAt)) ||
    typeof value.release !== "string" ||
    value.release.length === 0 ||
    typeof value.schema !== "string" ||
    !digest.test(value.schema) ||
    (value.parentId !== null &&
      (typeof value.parentId !== "string" || !uuid.test(value.parentId))) ||
    !isObjectReference(value.database) ||
    !isRecord(value.files)
  ) {
    throw new Error("Invalid recovery point manifest.");
  }
  const files: [string, RecoveryObject][] = [];
  for (const [path, object] of Object.entries(value.files)) {
    if (!isArchivePath(path) || !isObjectReference(object)) {
      throw new Error("Invalid recovery point file reference.");
    }
    files.push([path, object]);
  }
  return {
    id: value.id,
    completedAt: value.completedAt,
    release: value.release,
    schema: value.schema,
    parentId: value.parentId,
    database: value.database,
    files: Object.fromEntries(files),
  };
}

export async function readRecoveryPoints(directory: string) {
  const points = new Map<string, RecoveryPoint>();
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.name.endsWith(".json")) continue;
    const id = entry.name.slice(0, -5);
    if (!entry.isFile() || !uuid.test(id)) {
      throw new Error("Unexpected entry in the recovery manifest directory.");
    }
    const value: unknown = JSON.parse(
      await readFile(join(directory, entry.name), "utf8"),
    );
    const point = parseRecoveryPoint(value);
    if (point.id !== id)
      throw new Error("Recovery point filename does not match its manifest.");
    points.set(id, point);
  }
  return points;
}

export async function verifyRecoveryPoint(
  objectDirectory: string,
  points: ReadonlyMap<string, RecoveryPoint>,
  id: string,
) {
  const chain = resolveRecoveryChain(points, id);
  const verified = new Map<string, number>();
  for (const point of chain) {
    for (const object of [point.database, ...Object.values(point.files)]) {
      if (verified.has(object.sha256)) {
        if (verified.get(object.sha256) !== object.bytes) {
          throw new Error("Conflicting recovery object sizes in the chain.");
        }
        continue;
      }
      await verifyRecoveryObject(objectDirectory, object);
      verified.set(object.sha256, object.bytes);
    }
  }
  return chain;
}

export async function publishRecoveryPoint(
  manifestDirectory: string,
  objectDirectory: string,
  candidate: RecoveryPoint,
) {
  const point = parseRecoveryPoint(candidate);
  const points = await readRecoveryPoints(manifestDirectory);
  points.set(point.id, point);
  await verifyRecoveryPoint(objectDirectory, points, point.id);
  await appendRecoveryFile(manifestDirectory, `${point.id}.json`, point);
}
