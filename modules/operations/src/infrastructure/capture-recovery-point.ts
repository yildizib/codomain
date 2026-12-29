import { randomUUID } from "node:crypto";
import { mkdir, open, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type {
  RecoveryObject,
  RecoveryPoint,
} from "../domain/recovery-points.js";
import {
  latestRecoveryPoint,
  publishRecoveryPoint,
  readRecoveryPoints,
} from "./recovery-manifests.js";
import { storeRecoveryObject } from "./recovery-objects.js";
import { withRecoveryStore } from "./recovery-store.js";

export interface RecoveryCapture {
  destination: string;
  databaseDump: string;
  content: string;
  configuration: string;
  tls: string;
  release: string;
  schema: string;
  parentId: string | null;
  /** Also reports success here, for a reader without access to the backups. */
  statusDirectory?: string;
}

async function collectFiles(
  objectDirectory: string,
  source: string,
  prefix: string,
  files: Map<string, RecoveryObject>,
) {
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const local = join(source, entry.name);
    const archive = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      await collectFiles(objectDirectory, local, archive, files);
    } else if (entry.isFile()) {
      files.set(archive, await storeRecoveryObject(objectDirectory, local));
    } else {
      throw new Error(
        "Recovery sources must contain only regular files and directories.",
      );
    }
  }
}

async function publishBackupStatus(root: string, completedAt: string) {
  const temporary = join(root, `.backup-status-${randomUUID()}`);
  const file = await open(temporary, "wx", 0o600);
  try {
    try {
      await file.writeFile(`${completedAt}\n`, "utf8");
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, join(root, "last-successful-backup"));
    const directory = await open(root, "r");
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  } finally {
    await rm(temporary, { force: true });
  }
}

// The caller supplies a native PostgreSQL dump and quiescent source directories
// for one recovery point. The destination stays pinned for every write.
export function captureRecoveryPoint(input: RecoveryCapture) {
  return withRecoveryStore(input.destination, async (root) => {
    const objectDirectory = join(root, "objects");
    const manifestDirectory = join(root, "manifests");
    await mkdir(objectDirectory, { recursive: true, mode: 0o700 });
    await mkdir(manifestDirectory, { recursive: true, mode: 0o700 });
    const parentId =
      input.parentId === "latest"
        ? (latestRecoveryPoint(await readRecoveryPoints(manifestDirectory))
            ?.id ?? null)
        : input.parentId;
    const database = await storeRecoveryObject(
      objectDirectory,
      input.databaseDump,
    );
    const files = new Map<string, RecoveryObject>();
    await collectFiles(objectDirectory, input.content, "content", files);
    await collectFiles(
      objectDirectory,
      input.configuration,
      "configuration",
      files,
    );
    await collectFiles(objectDirectory, input.tls, "tls", files);
    const point: RecoveryPoint = {
      id: randomUUID(),
      completedAt: new Date().toISOString(),
      parentId,
      schema: input.schema,
      release: input.release,
      database,
      files: Object.fromEntries(files),
    };
    await publishRecoveryPoint(manifestDirectory, objectDirectory, point);
    await publishBackupStatus(root, point.completedAt);
    if (input.statusDirectory)
      await publishBackupStatus(input.statusDirectory, point.completedAt);
    return point.id;
  });
}
