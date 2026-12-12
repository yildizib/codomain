const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const producer = path.resolve("build/create-backup-manifest.js");
const verifier = path.resolve("build/verify-backup.js");
const roles = ["postgres", "quarantine", "content", "https"];
const run = (script, stage) => spawnSync(process.execPath, [script, stage]);
async function stage(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "manifest-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const role of roles) await fs.mkdir(path.join(root, role));
  await fs.writeFile(path.join(root, "postgres", "dump"), "database");
  return root;
}

test("creates deterministic verifier-compatible inventory without overwrite", async (t) => {
  const root = await stage(t);
  await fs.mkdir(path.join(root, "content", "nested"));
  await fs.writeFile(path.join(root, "content", "z"), "z");
  await fs.writeFile(path.join(root, "content", "nested", "a"), "a");
  assert.equal(run(producer, root).status, 0);
  const manifest = await fs.readFile(path.join(root, "manifest.json"), "utf8");
  assert.deepEqual(
    JSON.parse(manifest).entries.map((e) => `${e.role}/${e.path}`),
    ["postgres/dump", "content/nested/a", "content/z"],
  );
  assert.equal(run(verifier, root).status, 0);
  assert.notEqual(run(producer, root).status, 0);
  assert.equal(
    await fs.readFile(path.join(root, "manifest.json"), "utf8"),
    manifest,
  );
});

test("rejects missing roles, invalid dumps and unsafe entries without publication", async (t) => {
  for (const invalid of [
    "missing",
    "empty",
    "multiple",
    "symlink",
    "backslash",
  ]) {
    const root = await stage(t);
    if (invalid === "missing") await fs.rmdir(path.join(root, "https"));
    if (invalid === "empty")
      await fs.writeFile(path.join(root, "postgres", "dump"), "");
    if (invalid === "multiple")
      await fs.writeFile(path.join(root, "postgres", "other"), "x");
    if (invalid === "symlink")
      await fs.symlink("dump", path.join(root, "postgres", "link"));
    if (invalid === "backslash")
      await fs.writeFile(path.join(root, "content", "bad\\name"), "x");
    assert.notEqual(run(producer, root).status, 0, invalid);
    await assert.rejects(fs.stat(path.join(root, "manifest.json")), {
      code: "ENOENT",
    });
  }
});

test("concurrent creators cannot overwrite the published manifest", async (t) => {
  const root = await stage(t);
  const start = () =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [producer, root], {
        stdio: "ignore",
      });
      child.on("error", reject);
      child.on("exit", resolve);
    });
  const results = await Promise.all([start(), start()]);
  assert.deepEqual(results.sort(), [0, 1]);
  assert.equal(run(verifier, root).status, 0);
});
