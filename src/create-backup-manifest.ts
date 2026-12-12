import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { link, lstat, open, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { manifestName, registerManifestPath } from "./backup-manifest-path";

const roles = ["postgres", "quarantine", "content", "https"] as const;
type Role = (typeof roles)[number];
type Entry = { role: Role; path: string; bytes: number; sha256: string };

function fail(message: string): never {
  throw new Error(message);
}

async function createManifest(stage: string): Promise<void> {
  if (!(await lstat(stage)).isDirectory()) fail("Stage must be a directory");
  const top = (await readdir(stage, { encoding: "buffer" })).map(manifestName);
  if (top.length !== roles.length || !roles.every((role) => top.includes(role)))
    fail("Invalid stage inventory");

  const entries: Entry[] = [];
  const seen = new Set<string>();
  async function visit(
    directory: string,
    role: Role,
    prefix = "",
  ): Promise<void> {
    const names = (await readdir(directory, { encoding: "buffer" }))
      .map(manifestName)
      .sort();
    for (const name of names) {
      const relative = prefix ? `${prefix}/${name}` : name;
      registerManifestPath(seen, `${role}/${relative}`);
      const filename = path.join(directory, name);
      const stat = await lstat(filename);
      if (stat.isDirectory()) {
        await visit(filename, role, relative);
      } else if (stat.isFile()) {
        const hash = createHash("sha256");
        let bytes = 0;
        for await (const chunk of createReadStream(filename)) {
          const data = chunk as Buffer;
          bytes += data.length;
          if (!Number.isSafeInteger(bytes)) fail("Payload too large");
          hash.update(data);
        }
        entries.push({
          role,
          path: relative,
          bytes,
          sha256: hash.digest("hex"),
        });
      } else {
        fail("Unsafe filesystem entry");
      }
    }
  }

  for (const role of roles) {
    const directory = path.join(stage, role);
    if (!(await lstat(directory)).isDirectory())
      fail("Role root must be a directory");
    await visit(directory, role);
  }
  const dumps = entries.filter((entry) => entry.role === "postgres");
  if (dumps.length !== 1 || dumps[0].bytes === 0)
    fail("Expected one nonempty PostgreSQL dump");

  const temporary = path.join(stage, `.manifest-${randomUUID()}.tmp`);
  const file = await open(temporary, "wx", 0o600);
  try {
    await file.writeFile(
      `${JSON.stringify({ schemaVersion: 1, entries }, null, 2)}\n`,
    );
    await file.close();
    await link(temporary, path.join(stage, "manifest.json"));
  } finally {
    await file.close();
    await unlink(temporary);
  }
}

async function main(): Promise<void> {
  if (process.argv.length !== 3)
    fail("Usage: node build/create-backup-manifest.js <private-stage>");
  await createManifest(process.argv[2]);
  console.log("Staged backup manifest created");
}

main().catch((error: unknown) => {
  console.error(
    "Staged backup manifest creation failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});
