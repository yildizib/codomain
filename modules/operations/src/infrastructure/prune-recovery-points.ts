import { open, unlink } from "node:fs/promises";
import { join } from "node:path";
import {
  selectRetainedRecoveryPoints,
  type RecoveryRetention,
} from "../domain/recovery-points.js";
import {
  readRecoveryPoints,
  verifyRecoveryPoint,
} from "./recovery-manifests.js";
import { removeUnreferencedObjects } from "./recovery-objects.js";
import { withRecoveryStore } from "./recovery-store.js";

export const defaultRecoveryRetention: Readonly<RecoveryRetention> = {
  daily: 7,
  weekly: 4,
  monthly: 6,
};

export function pruneRecoveryPoints(
  destination: string,
  retention: Readonly<RecoveryRetention>,
) {
  if (
    Object.values(retention).some(
      (count) => !Number.isSafeInteger(count) || count < 1,
    )
  ) {
    throw new Error("Recovery retention counts must be positive integers.");
  }
  return withRecoveryStore(destination, async (root) => {
    const manifestDirectory = join(root, "manifests");
    const objectDirectory = join(root, "objects");
    const points = await readRecoveryPoints(manifestDirectory);
    if (!points.size)
      throw new Error("Cannot prune without a retained recovery point.");
    const retained = selectRetainedRecoveryPoints(points, retention);
    const references = new Set<string>();
    const verifiedPoints = new Set<string>();
    for (const id of retained) {
      if (verifiedPoints.has(id)) continue;
      for (const point of await verifyRecoveryPoint(
        objectDirectory,
        points,
        id,
      )) {
        verifiedPoints.add(point.id);
        references.add(point.database.sha256);
        for (const object of Object.values(point.files))
          references.add(object.sha256);
      }
    }
    // Remove descendants first so an interrupted prune keeps surviving chains valid.
    const expired = [...points.values()]
      .filter(({ id }) => !retained.has(id))
      .sort(
        (left, right) =>
          Date.parse(right.completedAt) - Date.parse(left.completedAt),
      );
    for (const { id } of expired)
      await unlink(join(manifestDirectory, `${id}.json`));
    const manifests = await open(manifestDirectory, "r");
    try {
      await manifests.sync();
    } finally {
      await manifests.close();
    }
    const removedObjects = await removeUnreferencedObjects(
      objectDirectory,
      references,
    );
    return { removedPoints: expired.length, removedObjects };
  });
}
