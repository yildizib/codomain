import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  storeRecoveryObject,
  verifyRecoveryObject,
} from "../src/infrastructure/recovery-objects";

let root: string;
let objects: string;
let source: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "codomain-recovery-objects-"));
  objects = join(root, "objects");
  source = join(root, "source");
  await mkdir(objects);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it("stores and verifies one immutable compressed object per byte sequence", async () => {
  const bytes = Buffer.from("Verified recovery evidence");
  await writeFile(source, bytes);
  const reference = await storeRecoveryObject(objects, source);
  const expected = createHash("sha256").update(bytes).digest("hex");
  expect(reference).toEqual({ sha256: expected, bytes: bytes.length });
  expect(await storeRecoveryObject(objects, source)).toEqual(reference);
  await expect(
    verifyRecoveryObject(objects, reference),
  ).resolves.toBeUndefined();
  expect(await readdir(objects)).toEqual([`${expected}.gz`]);
});

it("refuses corrupt reused objects without replacing previous evidence", async () => {
  await writeFile(source, "original");
  const reference = await storeRecoveryObject(objects, source);
  const object = join(objects, `${reference.sha256}.gz`);
  await writeFile(object, gzipSync("replaced"));
  await expect(verifyRecoveryObject(objects, reference)).rejects.toThrow(
    "checksum or size mismatch",
  );
  await expect(storeRecoveryObject(objects, source)).rejects.toThrow(
    "checksum or size mismatch",
  );
  expect(await readdir(objects)).toEqual([`${reference.sha256}.gz`]);
});

it("rejects path traversal and never creates a missing destination", async () => {
  await writeFile(source, "original");
  await expect(
    verifyRecoveryObject(objects, { sha256: "../source", bytes: 8 }),
  ).rejects.toThrow("Invalid recovery object digest.");
  await expect(
    storeRecoveryObject(join(root, "missing"), source),
  ).rejects.toThrow();
  expect((await readdir(root)).sort()).toEqual(["objects", "source"]);
});
