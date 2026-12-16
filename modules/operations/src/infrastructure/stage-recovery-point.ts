import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import {
  readRecoveryPoints,
  verifyRecoveryPoint,
} from "./recovery-manifests.js";
import { withRecoveryNfsMount } from "./recovery-mount.js";
import { restoreRecoveryObject } from "./recovery-objects.js";

export function stageRecoveryPoint(
  source: string,
  pointId: string,
  stagingParent: string,
) {
  if (!isAbsolute(stagingParent))
    throw new Error("Restore staging requires an absolute directory.");
  return withRecoveryNfsMount(source, async (mounted) => {
    const points = await readRecoveryPoints(join(mounted, "manifests"));
    const objects = join(mounted, "objects");
    const chain = await verifyRecoveryPoint(objects, points, pointId);
    const point = chain.at(-1);
    if (!point) throw new Error("The requested recovery point is unavailable.");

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
        id: point.id,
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
