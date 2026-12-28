import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { withRecoveryNfsMount } from "./recovery-mount.js";
import { storeRecoveryObject } from "./recovery-objects.js";
import { appendRecoveryFile } from "./site-deletion-ledger.js";

export function captureScopedRestoreBackup(
  directory: string,
  snapshot: {
    state: object;
    files: readonly { path: string; sha256: string; size: number }[];
  },
  openFile: (sha256: string) => Readable,
) {
  return withRecoveryNfsMount(directory, async (mounted) => {
    const root = join(mounted, "scoped-restores");
    const objects = join(root, "objects");
    for (const path of [root, objects]) {
      await mkdir(path, { recursive: true, mode: 0o700 });
      if (!(await lstat(path)).isDirectory())
        throw new Error("Invalid scoped backup directory.");
    }
    const verified = new Set<string>();
    for (const { sha256, size } of snapshot.files) {
      const key = `${sha256}:${size}`;
      if (verified.has(key)) continue;
      const actual = await storeRecoveryObject(objects, openFile(sha256));
      if (actual.sha256 !== sha256 || actual.bytes !== size)
        throw new Error(
          "A current file in the selected scope did not match the backup manifest.",
        );
      verified.add(key);
    }
    const id = randomUUID();
    const manifest = { id, completedAt: new Date().toISOString(), ...snapshot };
    await appendRecoveryFile(root, `${id}.json`, manifest);
    const stored = await readFile(join(root, `${id}.json`));
    if (!stored.equals(Buffer.from(JSON.stringify(manifest))))
      throw new Error("Could not verify the scoped backup manifest.");
    const mount = await open(mounted, "r");
    try {
      await mount.sync();
    } finally {
      await mount.close();
    }
    return { id, sha256: createHash("sha256").update(stored).digest("hex") };
  });
}
