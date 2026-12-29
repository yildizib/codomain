import { createHash } from "node:crypto";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { restoreRecoveryObject } from "../src/infrastructure/recovery-objects";
import {
  captureScopedRestoreBackup,
  pruneScopedRestoreBackups,
} from "../src/infrastructure/scoped-restore-backup";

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
  const receipt = await captureScopedRestoreBackup(
    directory,
    { state, files },
    stream,
  );
  expect(stream).toHaveBeenCalledExactlyOnceWith(sha256);
  const root = join(directory, "scoped-restores");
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
  await mkdir(join(directory, "scoped-restores"));
  await expect(
    captureScopedRestoreBackup(directory, { state, files }, () =>
      Readable.from(["wrong bytes"]),
    ),
  ).rejects.toThrow("did not match the backup manifest");
  expect(await readdir(join(directory, "scoped-restores"))).toEqual([
    "objects",
  ]);
});

const day = 86_400_000;

async function capture(contents: readonly string[], age = 0) {
  const captured = contents.map((content, index) => ({
    path: `${index}.html`,
    sha256: createHash("sha256").update(content).digest("hex"),
    size: Buffer.byteLength(content),
  }));
  const { id } = await captureScopedRestoreBackup(
    directory,
    { state, files: captured },
    (digest) =>
      Readable.from([
        contents[captured.findIndex(({ sha256 }) => sha256 === digest)],
      ]),
  );
  const manifest = join(directory, "scoped-restores", `${id}.json`);
  if (age)
    await writeFile(
      manifest,
      JSON.stringify({
        ...JSON.parse(await readFile(manifest, "utf8")),
        completedAt: new Date(now.getTime() - age).toISOString(),
      }),
    );
  return { id, objects: captured.map((file) => `${file.sha256}.gz`) };
}
const now = new Date();
const stored = () => readdir(join(directory, "scoped-restores", "objects"));

it("removes backups older than 30 days and only the objects no kept backup needs", async () => {
  const expired = await capture(["shared", "expired only"], 30 * day + 1);
  const kept = await capture(["shared", "kept"], 30 * day);
  expect(await pruneScopedRestoreBackups(directory, now)).toEqual({
    removedBackups: 1,
    removedObjects: 1,
  });
  expect((await readdir(join(directory, "scoped-restores"))).sort()).toEqual(
    [`${kept.id}.json`, "objects"].sort(),
  );
  expect((await stored()).sort()).toEqual(kept.objects.sort());
  expect(expired.objects.some((name) => kept.objects.includes(name))).toBe(
    true,
  );
});

it("removes nothing when any scoped backup manifest is unreadable", async () => {
  const expired = await capture(["expired"], 31 * day);
  const damaged = await capture(["damaged"], 31 * day);
  await writeFile(
    join(directory, "scoped-restores", `${damaged.id}.json`),
    JSON.stringify({ id: damaged.id, completedAt: "2020-01-01T00:00:00Z" }),
  );
  await expect(pruneScopedRestoreBackups(directory, now)).rejects.toThrow(
    "Invalid scoped backup manifest",
  );
  expect(await readdir(join(directory, "scoped-restores"))).toContain(
    `${expired.id}.json`,
  );
  expect(await stored()).toHaveLength(2);
});

it("does not prune while a backup is being captured", async () => {
  await capture(["expired"], 31 * day);
  let concurrent: Promise<unknown> | undefined;
  await captureScopedRestoreBackup(directory, { state, files }, () => {
    concurrent = pruneScopedRestoreBackups(directory, now);
    concurrent.catch(() => undefined);
    return Readable.from(
      (async function* () {
        await concurrent?.catch(() => undefined);
        yield bytes;
      })(),
    );
  });
  await expect(concurrent).rejects.toMatchObject({ code: "EEXIST" });
  expect(await stored()).toHaveLength(2);
  expect(await pruneScopedRestoreBackups(directory, now)).toEqual({
    removedBackups: 1,
    removedObjects: 1,
  });
});

it("has nothing to prune before the first scoped backup", async () => {
  expect(await pruneScopedRestoreBackups(directory, now)).toEqual({
    removedBackups: 0,
    removedObjects: 0,
  });
  expect(await readdir(directory)).toEqual([]);
});
