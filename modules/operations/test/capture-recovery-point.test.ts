import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  captureRecoveryPoint,
  type RecoveryCapture,
} from "../src/infrastructure/capture-recovery-point";
import {
  readRecoveryPoints,
  verifyRecoveryPoint,
} from "../src/infrastructure/recovery-manifests";
import { pruneRecoveryPoints } from "../src/infrastructure/prune-recovery-points";
import { stageRecoveryPoint } from "../src/infrastructure/stage-recovery-point";

const { withRecoveryNfsMount } = vi.hoisted(() => ({
  withRecoveryNfsMount:
    vi.fn<
      (
        directory: string,
        operation: (path: string) => Promise<string>,
      ) => Promise<string>
    >(),
}));
vi.mock("../src/infrastructure/recovery-mount", () => ({
  withRecoveryNfsMount,
}));

let root: string;
let input: RecoveryCapture;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "codomain-recovery-point-"));
  input = {
    destination: join(root, "backup"),
    databaseDump: join(root, "db"),
    content: join(root, "content"),
    configuration: join(root, "config"),
    tls: join(root, "tls"),
    release: "v1.0.0",
    schema: "a".repeat(64),
    parentId: null,
  };
  for (const directory of [
    input.destination,
    input.content,
    input.configuration,
    input.tls,
  ]) {
    await mkdir(directory);
  }
  await writeFile(input.databaseDump, "fixture database dump");
  await writeFile(join(input.content, "page.html"), "site snapshot");
  await writeFile(join(input.configuration, "Caddyfile"), "routing fixture");
  await mkdir(join(input.tls, "certificates"));
  await writeFile(
    join(input.tls, "certificates", "certificate"),
    "TLS fixture",
  );
  withRecoveryNfsMount.mockImplementation((directory, operation) =>
    operation(directory),
  );
});

afterEach(async () => {
  vi.useRealTimers();
  vi.resetAllMocks();
  await rm(root, { recursive: true, force: true });
});

it("selects the newest verified point at or before a UTC date and reports the resolved ID", async () => {
  vi.setSystemTime(new Date("2026-01-02T06:00:00.000Z"));
  const first = await captureRecoveryPoint(input);
  vi.setSystemTime(new Date("2026-01-03T06:00:00.000Z"));
  const next = await captureRecoveryPoint({ ...input, parentId: first });
  const intermediate = join(root, "dated-staging");
  await mkdir(intermediate);

  await expect(
    stageRecoveryPoint(input.destination, "2026-01-02", intermediate),
  ).resolves.toMatchObject({
    id: first,
    requested: "2026-01-02",
  });
  await expect(
    stageRecoveryPoint(input.destination, "2026-01-03T06:00:00Z", intermediate),
  ).resolves.toMatchObject({ id: next });
  await expect(
    stageRecoveryPoint(input.destination, "2026-01-01", intermediate),
  ).rejects.toThrow("No recovery point");
  await expect(
    stageRecoveryPoint(input.destination, "2026-02-30", intermediate),
  ).rejects.toThrow("Invalid recovery point UTC date");
});

it("binds staging to the verified chain independent of JSON property order", async () => {
  const parentId = await captureRecoveryPoint(input);
  const pointId = await captureRecoveryPoint({ ...input, parentId });
  const staging = join(root, "manifest-staging");
  await mkdir(staging);
  const stage = () => stageRecoveryPoint(input.destination, pointId, staging);
  const first = await stage();
  expect(first.manifestSha256).toMatch(/^[a-f0-9]{64}$/);

  const path = join(input.destination, "manifests", `${parentId}.json`);
  const parent = (
    await readRecoveryPoints(join(input.destination, "manifests"))
  ).get(parentId);
  if (!parent) throw new Error("Missing captured parent");
  const { files, ...metadata } = parent;
  await writeFile(
    path,
    JSON.stringify({
      files: Object.fromEntries(Object.entries(files).reverse()),
      ...metadata,
    }),
  );
  expect((await stage()).manifestSha256).toBe(first.manifestSha256);

  await writeFile(path, JSON.stringify({ ...parent, release: "v2.0.0" }));
  expect((await stage()).manifestSha256).not.toBe(first.manifestSha256);
});

it("publishes a verified recovery point and success timestamp, fail-closing on a corrupt ancestor", async () => {
  const id = await captureRecoveryPoint(input);
  const status = join(input.destination, "last-successful-backup");
  const manifests = join(input.destination, "manifests");
  const objects = join(input.destination, "objects");
  const points = await readRecoveryPoints(manifests);
  const point = points.get(id);
  expect(point).toBeDefined();
  expect(Object.keys(point!.files).sort()).toEqual([
    "configuration/Caddyfile",
    "content/page.html",
    "tls/certificates/certificate",
  ]);
  expect(await verifyRecoveryPoint(objects, points, id)).toEqual([point]);
  const originalSuccess = await readFile(status, "utf8");
  expect(originalSuccess.trim()).toBe(point!.completedAt);

  await writeFile(
    join(objects, `${point!.database.sha256}.gz`),
    "corrupt object",
  );
  await writeFile(input.databaseDump, "next fixture database dump");
  await expect(
    captureRecoveryPoint({ ...input, parentId: id }),
  ).rejects.toThrow();
  expect(await readdir(manifests)).toEqual([`${id}.json`]);
  expect(await readFile(status, "utf8")).toBe(originalSuccess);
});

it("reports success where the health view can read it without the backups", async () => {
  const statusDirectory = join(root, "status");
  await mkdir(statusDirectory);
  await captureRecoveryPoint({ ...input, statusDirectory });
  expect(
    await readFile(join(statusDirectory, "last-successful-backup"), "utf8"),
  ).toBe(
    await readFile(join(input.destination, "last-successful-backup"), "utf8"),
  );
  expect(await readdir(statusDirectory)).toEqual(["last-successful-backup"]);
});

it("writes nothing if the independent destination cannot be opened", async () => {
  withRecoveryNfsMount.mockRejectedValueOnce(new Error("NFS unavailable"));
  await expect(captureRecoveryPoint(input)).rejects.toThrow("NFS unavailable");
  expect(await readdir(input.destination)).toEqual([]);
});

it("selects an incremental parent when a verified point exists and starts a full chain otherwise", async () => {
  const manifests = join(input.destination, "manifests");
  const objects = join(input.destination, "objects");
  const first = await captureRecoveryPoint({ ...input, parentId: "latest" });
  await writeFile(input.databaseDump, "updated fixture database dump");
  const second = await captureRecoveryPoint({ ...input, parentId: "latest" });
  const points = await readRecoveryPoints(manifests);
  expect(points.get(first)?.parentId).toBeNull();
  expect(points.get(second)?.parentId).toBe(first);
  expect(
    (await verifyRecoveryPoint(objects, points, second)).map(({ id }) => id),
  ).toEqual([first, second]);
});

it("rejects links instead of collecting unintended data from another directory", async () => {
  await symlink(input.databaseDump, join(input.configuration, "outside"));
  await expect(captureRecoveryPoint(input)).rejects.toThrow(
    "only regular files and directories",
  );
  expect(await readdir(join(input.destination, "manifests"))).toEqual([]);
});

it("prunes only expired points and objects outside the retained dependency graph", async () => {
  const expired = await captureRecoveryPoint(input);
  const manifests = join(input.destination, "manifests");
  const objects = join(input.destination, "objects");
  const older = (await readRecoveryPoints(manifests)).get(expired);
  expect(older).toBeDefined();
  await writeFile(
    join(manifests, `${expired}.json`),
    JSON.stringify({ ...older, completedAt: "2020-01-01T00:00:00.000Z" }),
  );
  await writeFile(input.databaseDump, "newer database dump");
  const kept = await captureRecoveryPoint(input);
  await writeFile(join(objects, "unrelated"), "leave untouched");
  expect(
    await pruneRecoveryPoints(input.destination, {
      daily: 1,
      weekly: 1,
      monthly: 1,
    }),
  ).toEqual({ removedPoints: 1, removedObjects: 1 });
  expect(await readdir(manifests)).toEqual([`${kept}.json`]);
  const remaining = await readRecoveryPoints(manifests);
  await expect(
    verifyRecoveryPoint(objects, remaining, kept),
  ).resolves.toHaveLength(1);
  expect(await readFile(join(objects, "unrelated"), "utf8")).toBe(
    "leave untouched",
  );
});

it("stages verified database and site files into an isolated directory", async () => {
  const id = await captureRecoveryPoint(input);
  const intermediate = join(root, "staging");
  await mkdir(intermediate);
  const staged = await stageRecoveryPoint(input.destination, id, intermediate);
  expect(staged).toMatchObject({
    id,
    release: input.release,
    schema: input.schema,
  });
  expect(await readFile(join(staged.directory, "database.dump"), "utf8")).toBe(
    "fixture database dump",
  );
  expect(
    await readFile(join(staged.directory, "content", "page.html"), "utf8"),
  ).toBe("site snapshot");
  expect(
    await readFile(
      join(staged.directory, "tls", "certificates", "certificate"),
      "utf8",
    ),
  ).toBe("TLS fixture");
  expect(await readFile(join(input.content, "page.html"), "utf8")).toBe(
    "site snapshot",
  );
});

it("leaves the target untouched when a manifest requests an unexpected file scope", async () => {
  const id = await captureRecoveryPoint(input);
  const manifests = join(input.destination, "manifests");
  const point = (await readRecoveryPoints(manifests)).get(id);
  expect(point).toBeDefined();
  const malicious = { ...point, files: { "outside/escape": point?.database } };
  await writeFile(join(manifests, `${id}.json`), JSON.stringify(malicious));
  const intermediate = join(root, "staging");
  await mkdir(intermediate);
  await expect(
    stageRecoveryPoint(input.destination, id, intermediate),
  ).rejects.toThrow("Unexpected restore file scope.");
  expect(await readdir(intermediate)).toEqual([]);
});
