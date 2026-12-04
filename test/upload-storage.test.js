const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  mkdtemp,
  readdir,
  readFile,
  symlink,
  rm,
  writeFile,
} = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { Readable } = require("node:stream");
const { createHash } = require("node:crypto");
const { writeQuarantineFile } = require("../build/upload-storage");
const digest = (value) => createHash("sha256").update(value).digest("hex");

test("durable slots reject mismatches and interrupted streams without replacing files", async () => {
  const root = await mkdtemp(join(tmpdir(), "codomain-quarantine-"));
  const put = (id, bytes, size = bytes.length, hash = digest(bytes)) =>
    writeQuarantineFile(
      root,
      "1",
      id,
      size,
      hash,
      Readable.from([bytes.subarray(0, 2), bytes.subarray(2)]),
    );
  try {
    const bytes = Buffer.from("hello world");
    await Promise.all([put("2", bytes), put("2", bytes)]);
    assert.deepEqual(await readFile(join(root, "1-2")), bytes);
    await assert.rejects(put("2", Buffer.from("other")), /conflict/);
    await assert.rejects(put("3", bytes, bytes.length + 1), /mismatch/);
    await assert.rejects(put("3", bytes, bytes.length - 1), /mismatch/);
    await assert.rejects(
      put("3", bytes, bytes.length, digest("wrong")),
      /mismatch/,
    );
    const broken = new Readable({
      read() {
        this.destroy(new Error("interrupted"));
      },
    });
    await assert.rejects(
      writeQuarantineFile(root, "1", "3", 1, digest("x"), broken),
      /interrupted/,
    );
    await assert.rejects(
      writeQuarantineFile(root, "../1", "3", 0, digest(""), Readable.from([])),
      /Invalid/,
    );
    await writeFile(join(root, "victim"), "untouched");
    await symlink(join(root, "victim"), join(root, "1-4"));
    await assert.rejects(put("4", bytes));
    assert.equal(await readFile(join(root, "victim"), "utf8"), "untouched");
    assert.deepEqual((await readdir(root)).sort(), ["1-2", "1-4", "victim"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
