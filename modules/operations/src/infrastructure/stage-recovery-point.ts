import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import {
  latestRecoveryPoint,
  readRecoveryPoints,
  verifyRecoveryPoint,
} from "./recovery-manifests.js";
import { withRecoveryNfsMount } from "./recovery-mount.js";
import { restoreRecoveryObject } from "./recovery-objects.js";

export function stageRecoveryPoint(
  source: string,
  requested: string,
  stagingParent: string,
) {
  if (!isAbsolute(stagingParent))
    throw new Error("Restore staging requires an absolute directory.");
  return withRecoveryNfsMount(source, async (mounted) => {
    const points = await readRecoveryPoints(join(mounted, "manifests"));
    const objects = join(mounted, "objects");
    let pointId = requested;
    if (
      /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)?$/.test(requested)
    ) {
      let canonical = requested;
      if (requested.length === 10) canonical = `${requested}T23:59:59.999Z`;
      if (requested.length === 20) canonical = requested.replace(/Z$/, ".000Z");
      const cutoff = new Date(canonical);
      if (
        !Number.isFinite(cutoff.getTime()) ||
        cutoff.toISOString() !== canonical
      ) {
        throw new Error("Invalid recovery point UTC date.");
      }
      const selected = latestRecoveryPoint(points, cutoff.getTime());
      if (!selected)
        throw new Error("No recovery point exists at or before that UTC date.");
      pointId = selected.id;
    }
    const chain = await verifyRecoveryPoint(objects, points, pointId);
    const point = chain.at(-1);
    if (!point) throw new Error("The requested recovery point is unavailable.");
    const manifestSha256 = createHash("sha256")
      .update(
        JSON.stringify(
          chain.map(
            ({
              id,
              parentId,
              completedAt,
              release,
              schema,
              database,
              files,
            }) => [
              id,
              parentId,
              completedAt,
              release,
              schema,
              [database.sha256, database.bytes],
              Object.entries(files)
                .sort(([left], [right]) => (left < right ? -1 : 1))
                .map(([path, object]) => [path, object.sha256, object.bytes]),
            ],
          ),
        ),
      )
      .digest("hex");

    const directory = await mkdtemp(join(stagingParent, "codomain-restore-"));
    try {
      await restoreRecoveryObject(
        objects,
        point.database,
        join(directory, "database.dump"),
      );
      for (const root of ["configuration", "content", "tls"]) {
        await mkdir(join(directory, root), { mode: 0o700 });
      }
      for (const [path, object] of Object.entries(point.files)) {
        if (!/^(?:configuration|content|tls)\//.test(path)) {
          throw new Error("Unexpected restore file scope.");
        }
        const target = join(directory, path);
        await mkdir(dirname(target), { recursive: true, mode: 0o700 });
        await restoreRecoveryObject(objects, object, target);
      }
      return {
        directory,
        requested,
        id: point.id,
        manifestSha256,
        completedAt: point.completedAt,
        release: point.release,
        schema: point.schema,
      };
    } catch (error) {
      await rm(directory, { recursive: true, force: true });
      throw error;
    }
  });
}
