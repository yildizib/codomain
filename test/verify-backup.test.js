const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  symlinkSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");

const cli = path.resolve("build/verify-backup.js");
function fixture() {
  const stage = mkdtempSync(path.join(tmpdir(), "codomain-verify-"));
  for (const role of ["postgres", "quarantine", "content", "https"])
    mkdirSync(path.join(stage, role));
  const payload = Buffer.from("dump");
  writeFileSync(path.join(stage, "postgres", "dump"), payload);
  const manifest = {
    schemaVersion: 1,
    entries: [
      {
        role: "postgres",
        path: "dump",
        bytes: payload.length,
        sha256: createHash("sha256").update(payload).digest("hex"),
      },
    ],
  };
  const save = () =>
    writeFileSync(path.join(stage, "manifest.json"), JSON.stringify(manifest));
  save();
  return { stage, manifest, save };
}
function run(stage) {
  return spawnSync(process.execPath, [cli, stage], { encoding: "utf8" });
}

test("staged verifier accepts complete bytes and rejects invalid sets", async (t) => {
  const cases = [
    ["intact", () => {}, 0],
    [
      "same-size corruption",
      ({ stage }) =>
        writeFileSync(path.join(stage, "postgres", "dump"), "DUMP"),
      1,
    ],
    ["missing", ({ stage }) => rmSync(path.join(stage, "postgres", "dump")), 1],
    [
      "extra",
      ({ stage }) => writeFileSync(path.join(stage, "content", "extra"), "x"),
      1,
    ],
    [
      "unknown role",
      ({ manifest, save }) => {
        manifest.entries[0].role = "other";
        save();
      },
      1,
    ],
    [
      "unsafe path",
      ({ manifest, save }) => {
        manifest.entries[0].path = "../dump";
        save();
      },
      1,
    ],
    [
      "duplicate",
      ({ manifest, save }) => {
        manifest.entries.push(manifest.entries[0]);
        save();
      },
      1,
    ],
    [
      "unsupported version",
      ({ manifest, save }) => {
        manifest.schemaVersion = 2;
        save();
      },
      1,
    ],
    [
      "bad digest",
      ({ manifest, save }) => {
        manifest.entries[0].sha256 = "bad";
        save();
      },
      1,
    ],
    [
      "empty dump",
      ({ manifest, save }) => {
        manifest.entries[0].bytes = 0;
        save();
      },
      1,
    ],
    [
      "symlink",
      ({ stage }) =>
        symlinkSync(
          path.join(stage, "postgres", "dump"),
          path.join(stage, "content", "link"),
        ),
      1,
    ],
    [
      "missing role root",
      ({ stage }) => rmSync(path.join(stage, "https"), { recursive: true }),
      1,
    ],
    [
      "malformed json",
      ({ stage }) => writeFileSync(path.join(stage, "manifest.json"), "{"),
      1,
    ],
  ];
  for (const [name, mutate, status] of cases)
    await t.test(name, () => {
      const data = fixture();
      try {
        mutate(data);
        const result = run(data.stage);
        assert.equal(result.status, status, result.stderr);
      } finally {
        rmSync(data.stage, { recursive: true, force: true });
      }
    });
});
