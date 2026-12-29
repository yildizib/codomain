import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { link, open, readdir, rm, unlink } from "node:fs/promises";
import { join } from "node:path";
import { Transform, Writable } from "node:stream";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import type { RecoveryObject } from "../domain/recovery-points.js";

function measureObject() {
  const hash = createHash("sha256");
  let bytes = 0;
  const stream = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  return { stream, result: () => ({ sha256: hash.digest("hex"), bytes }) };
}

function objectPath(directory: string, sha256: string) {
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error("Invalid recovery object digest.");
  }
  return join(directory, `${sha256}.gz`);
}

export async function verifyRecoveryObject(
  directory: string,
  object: RecoveryObject,
) {
  const measured = measureObject();
  await pipeline(
    createReadStream(objectPath(directory, object.sha256)),
    createGunzip(),
    measured.stream,
    new Writable({ write: (_chunk, _encoding, callback) => callback() }),
  );
  const actual = measured.result();
  if (actual.sha256 !== object.sha256 || actual.bytes !== object.bytes) {
    throw new Error("Recovery object checksum or size mismatch.");
  }
}

export async function restoreRecoveryObject(
  directory: string,
  object: RecoveryObject,
  destination: string,
) {
  const measured = measureObject();
  await pipeline(
    createReadStream(objectPath(directory, object.sha256)),
    createGunzip(),
    measured.stream,
    createWriteStream(destination, { flags: "wx", mode: 0o600 }),
  );
  const actual = measured.result();
  if (actual.sha256 !== object.sha256 || actual.bytes !== object.bytes) {
    throw new Error("Restored object checksum or size mismatch.");
  }
}

export async function storeRecoveryObject(
  directory: string,
  source: string | Readable,
) {
  const temporary = join(directory, `.pending-${randomUUID()}`);
  const measured = measureObject();
  try {
    await pipeline(
      typeof source === "string" ? createReadStream(source) : source,
      measured.stream,
      createGzip(),
      createWriteStream(temporary, { flags: "wx", mode: 0o600 }),
    );
    const object = measured.result();
    const target = objectPath(directory, object.sha256);
    const file = await open(temporary, "r");
    try {
      await file.sync();
    } finally {
      await file.close();
    }
    try {
      await link(temporary, target);
    } catch (error) {
      if (!(
        error instanceof Error &&
        "code" in error &&
        error.code === "EEXIST"
      ))
        throw error;
    }
    await verifyRecoveryObject(directory, object);
    const parent = await open(directory, "r");
    try {
      await parent.sync();
    } finally {
      await parent.close();
    }
    return object;
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function removeUnreferencedObjects(
  directory: string,
  references: ReadonlySet<string>,
) {
  let removed = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (
      entry.isFile() &&
      /^[a-f0-9]{64}\.gz$/.test(entry.name) &&
      !references.has(entry.name.slice(0, -3))
    ) {
      await unlink(join(directory, entry.name));
      removed++;
    }
  }
  return removed;
}
