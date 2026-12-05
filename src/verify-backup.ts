import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile, readdir } from "node:fs/promises";
import path from "node:path";

const roles = ["postgres", "quarantine", "content", "https"] as const;
type Role = (typeof roles)[number];
type Entry = { role: Role; path: string; bytes: number; sha256: string };

function fail(message: string): never {
  throw new Error(message);
}

function parseManifest(value: unknown): Entry[] {
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail("Invalid manifest");
  const manifest = value as Record<string, unknown>;
  if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.entries))
    fail("Invalid manifest");
  const seen = new Set<string>();
  const entries = manifest.entries.map((item: unknown): Entry => {
    if (!item || typeof item !== "object" || Array.isArray(item))
      fail("Invalid entry");
    const entry = item as Record<string, unknown>;
    if (
      typeof entry.role !== "string" ||
      !roles.includes(entry.role as Role) ||
      typeof entry.path !== "string" ||
      !entry.path ||
      entry.path.includes("\\") ||
      entry.path
        .split("/")
        .some(
          (part) =>
            !part || part === "." || part === ".." || part.includes("\0"),
        ) ||
      typeof entry.bytes !== "number" ||
      !Number.isSafeInteger(entry.bytes) ||
      entry.bytes < 0 ||
      typeof entry.sha256 !== "string" ||
      !/^[0-9a-f]{64}$/.test(entry.sha256)
    )
      fail("Invalid entry");
    const key = `${entry.role}/${entry.path}`;
    if (seen.has(key)) fail("Duplicate entry");
    seen.add(key);
    return entry as Entry;
  });
  const dumps = entries.filter((entry) => entry.role === "postgres");
  if (dumps.length !== 1 || dumps[0].bytes === 0)
    fail("Expected one nonempty PostgreSQL dump");
  return entries;
}

async function verifyFile(filename: string, entry: Entry): Promise<void> {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(filename)) {
    const data = chunk as Buffer;
    bytes += data.length;
    hash.update(data);
  }
  if (bytes !== entry.bytes || hash.digest("hex") !== entry.sha256)
    fail("Payload mismatch");
}

async function verifyStage(stage: string): Promise<void> {
  const root = await lstat(stage);
  if (!root.isDirectory()) fail("Stage must be a directory");
  const top = await readdir(stage);
  if (
    top.length !== 5 ||
    !["manifest.json", ...roles].every((name) => top.includes(name))
  )
    fail("Invalid stage inventory");
  if (!(await lstat(path.join(stage, "manifest.json"))).isFile())
    fail("Manifest must be a regular file");
  const entries = parseManifest(
    JSON.parse(
      await readFile(path.join(stage, "manifest.json"), "utf8"),
    ) as unknown,
  );
  const remaining = new Map(
    entries.map((entry) => [`${entry.role}/${entry.path}`, entry]),
  );
  async function visit(
    directory: string,
    role: Role,
    prefix = "",
  ): Promise<void> {
    for (const name of await readdir(directory)) {
      const relative = prefix ? `${prefix}/${name}` : name;
      const filename = path.join(directory, name);
      const stat = await lstat(filename);
      if (stat.isDirectory()) await visit(filename, role, relative);
      else if (stat.isFile()) {
        const key = `${role}/${relative}`;
        const entry = remaining.get(key);
        if (!entry) fail("Unexpected payload");
        await verifyFile(filename, entry);
        remaining.delete(key);
      } else fail("Unsafe filesystem entry");
    }
  }
  for (const role of roles) {
    const directory = path.join(stage, role);
    if (!(await lstat(directory)).isDirectory())
      fail("Role root must be a directory");
    await visit(directory, role);
  }
  if (remaining.size) fail("Missing payload");
}

async function main(): Promise<void> {
  if (process.argv.length !== 3)
    fail("Usage: node build/verify-backup.js <private-stage>");
  await verifyStage(process.argv[2]);
  console.log("Staged backup integrity verified");
}

main().catch((error: unknown) => {
  console.error(
    "Staged backup verification failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});
