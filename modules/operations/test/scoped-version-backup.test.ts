import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { restoreRecoveryObject } from "../src/infrastructure/recovery-objects";
import { captureScopedVersionBackup } from "../src/infrastructure/scoped-version-backup";

vi.mock("../src/infrastructure/recovery-mount", () => ({
  withRecoveryNfsMount: (
    path: string,
    operation: (mount: string) => Promise<unknown>,
  ) => operation(path),
}));

let directory: string;
const bytes = "current verified bytes";
const sha256 = createHash("sha256").update(bytes).digest("hex");
const size = Buffer.byteLength(bytes);
const files = [
  { path: "index.html", sha256, size },
  { path: "copy.html", sha256, size },
];
const state = { site: "fixture", version: 3 };

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "codomain-scoped-backup-"));
});
afterEach(async () => rm(directory, { recursive: true, force: true }));

it("publishes a checksum-verified manifest after verifying all unique file bytes", async () => {
  const stream = vi.fn(() => Readable.from([bytes]));
  const receipt = await captureScopedVersionBackup(
    directory,
    { state, files },
    stream,
  );
  expect(stream).toHaveBeenCalledExactlyOnceWith(sha256);
  const root = join(directory, "scoped-versions");
  const manifest = await readFile(join(root, `${receipt.id}.json`));
  expect(createHash("sha256").update(manifest).digest("hex")).toBe(
    receipt.sha256,
  );
  expect(JSON.parse(manifest.toString())).toMatchObject({ state, files });
  const restored = join(directory, "restored.html");
  await restoreRecoveryObject(
    join(root, "objects"),
    { sha256, bytes: size },
    restored,
  );
  expect(await readFile(restored, "utf8")).toBe(bytes);
});

it("refuses changed file content without publishing the backup manifest", async () => {
  await mkdir(join(directory, "scoped-versions"));
  await expect(
    captureScopedVersionBackup(directory, { state, files }, () =>
      Readable.from(["wrong bytes"]),
    ),
  ).rejects.toThrow("did not match the backup manifest");
  expect(await readdir(join(directory, "scoped-versions"))).toEqual([
    "objects",
  ]);
});
