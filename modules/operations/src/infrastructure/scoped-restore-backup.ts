import { createHash, randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  unlink,
} from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { digest, isRecord, uuid } from "./recovery-manifests.js";
import { withRecoveryNfsMount } from "./recovery-mount.js";
import {
  removeUnreferencedObjects,
  storeRecoveryObject,
} from "./recovery-objects.js";
import { withRecoveryLock } from "./recovery-store.js";
import { appendRecoveryFile } from "./site-deletion-ledger.js";

const retentionMs = 30 * 24 * 60 * 60 * 1000;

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
    return withRecoveryLock(join(root, ".lock"), async () => {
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
      const manifest = {
        id,
        completedAt: new Date().toISOString(),
        ...snapshot,
      };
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
  });
}

async function readScopedBackup(root: string, name: string) {
  const id = name.slice(0, -5);
  const value: unknown = JSON.parse(await readFile(join(root, name), "utf8"));
  if (
    !uuid.test(id) ||
    !isRecord(value) ||
    value.id !== id ||
    typeof value.completedAt !== "string" ||
    !Number.isFinite(Date.parse(value.completedAt)) ||
    !Array.isArray(value.files)
  )
    throw new Error("Invalid scoped backup manifest.");
  const objects = value.files.map((file: unknown) => {
    if (
      !isRecord(file) ||
      typeof file.sha256 !== "string" ||
      !digest.test(file.sha256)
    )
      throw new Error("Invalid scoped backup manifest.");
    return file.sha256;
  });
  return { completedAt: Date.parse(value.completedAt), objects };
}

// Every manifest is read before anything is removed, so a damaged one stops the
// run. Manifests go first: an interrupted run leaves only unreferenced objects.
export function pruneScopedRestoreBackups(directory: string, now: Date) {
  return withRecoveryNfsMount(directory, async (mounted) => {
    if (!(await readdir(mounted)).includes("scoped-restores"))
      return { removedBackups: 0, removedObjects: 0 };
    const root = join(mounted, "scoped-restores");
    if (!(await lstat(root)).isDirectory())
      throw new Error("Invalid scoped backup directory.");
    return withRecoveryLock(join(root, ".lock"), async () => {
      const names = (await readdir(root)).filter((name) =>
        name.endsWith(".json"),
      );
      const references = new Set<string>();
      const expired: string[] = [];
      for (const name of names) {
        const backup = await readScopedBackup(root, name);
        if (now.getTime() - backup.completedAt > retentionMs)
          expired.push(name);
        else for (const sha256 of backup.objects) references.add(sha256);
      }
      for (const name of expired) await unlink(join(root, name));
      const manifests = await open(root, "r");
      try {
        await manifests.sync();
      } finally {
        await manifests.close();
      }
      return {
        removedBackups: expired.length,
        removedObjects: await removeUnreferencedObjects(
          join(root, "objects"),
          references,
        ),
      };
    });
  });
}
