const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
const { database } = require("../build/database");
const {
  startUpload,
  getUploadSlot,
  markUploadSlotReady,
  finalizeUpload,
} = require("../build/uploads");

test("upload coordinator retries, authorization and atomic acceptance in PostgreSQL", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-f004-db-"));
  const old = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://localhost:25459/postgres";
  let db;
  try {
    execFileSync("initdb", ["-D", dir, "-A", "trust", "--no-locale"], {
      stdio: "ignore",
    });
    execFileSync(
      "pg_ctl",
      [
        "-D",
        dir,
        "-o",
        "-p 25459 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    await db.runMigrations({ transaction: "all" });
    const makeAccount = async (email) =>
      (
        await db.query(
          "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ($1,'hash','192.0.2.1',now()) RETURNING id",
          [email],
        )
      )[0].id;
    const a = await makeAccount("a@example.test"),
      b = await makeAccount("b@example.test");
    const site = (
      await db.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
        [a],
      )
    )[0].id;
    const otherSite = (
      await db.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
        [b],
      )
    )[0].id;
    const digest = (x) => createHash("sha256").update(x).digest("hex");
    const credential = async (account, raw) =>
      (
        await db.query(
          "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
          [account, digest(raw)],
        )
      )[0].id;
    const a1 = await credential(a, "one"),
      a2 = await credential(a, "two"),
      b1 = await credential(b, "other");
    const auth = { credentialId: a1, tokenHash: digest("one") },
      next = { credentialId: a2, tokenHash: digest("two") },
      foreign = { credentialId: b1, tokenHash: digest("other") };
    const input = {
      siteId: site,
      requestKey: "test-key",
      files: [
        { path: "index.html", size: 3, sha256: digest("abc") },
        { path: "app.js", size: 0, sha256: digest("") },
      ],
    };
    const [first, retry] = await Promise.all([
      startUpload(db, auth, input),
      startUpload(db, next, { ...input, files: [...input.files].reverse() }),
    ]);
    assert.deepEqual(first, retry);
    await assert.rejects(
      () =>
        startUpload(db, auth, {
          ...input,
          files: [{ ...input.files[0], size: 4 }],
        }),
      (e) => e.code === "conflict",
    );
    await assert.rejects(
      () => startUpload(db, auth, { ...input, siteId: otherSite }),
      (e) => e.code === "forbidden",
    );
    await assert.rejects(
      () =>
        startUpload(db, auth, {
          ...input,
          files: [{ ...input.files[0], path: "../escape" }],
        }),
      (e) => e.code === "invalid",
    );
    await assert.rejects(
      () => finalizeUpload(db, auth, first.uploadId),
      (e) => e.code === "incomplete",
    );
    assert.equal(
      Number((await db.query("SELECT count(*) FROM upload_jobs"))[0].count),
      0,
    );
    const file = first.files.find((f) => f.path === "index.html"),
      empty = first.files.find((f) => f.path === "app.js");
    assert.deepEqual(
      await getUploadSlot(db, auth, first.uploadId, file.fileId),
      { size: 3, sha256: digest("abc") },
    );
    await assert.rejects(
      () => getUploadSlot(db, foreign, first.uploadId, file.fileId),
      (e) => e.code === "not_found",
    );
    await assert.rejects(
      () =>
        markUploadSlotReady(db, auth, first.uploadId, "9223372036854775808"),
      (e) => e.code === "invalid",
    );
    await markUploadSlotReady(db, auth, first.uploadId, file.fileId);
    await db.query("UPDATE mcp_credentials SET state='Revoked' WHERE id=$1", [
      a1,
    ]);
    await assert.rejects(
      () => markUploadSlotReady(db, auth, first.uploadId, empty.fileId),
      (e) => e.code === "forbidden",
    );
    await markUploadSlotReady(db, next, first.uploadId, empty.fileId);
    await db.query(
      `CREATE FUNCTION reject_job() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test'; END $$`,
    );
    await db.query(
      "CREATE TRIGGER reject_job BEFORE INSERT ON upload_jobs FOR EACH ROW EXECUTE FUNCTION reject_job()",
    );
    await assert.rejects(() => finalizeUpload(db, next, first.uploadId));
    assert.equal(
      Number(
        (await db.query("SELECT count(*) FROM upload_operations"))[0].count,
      ),
      0,
    );
    assert.equal(
      (
        await db.query("SELECT state FROM upload_sessions WHERE id=$1", [
          first.uploadId,
        ])
      )[0].state,
      "Open",
    );
    await db.query("DROP TRIGGER reject_job ON upload_jobs");
    const operations = await Promise.all([
      finalizeUpload(db, next, first.uploadId),
      finalizeUpload(db, next, first.uploadId),
    ]);
    assert.deepEqual(operations[0], operations[1]);
    assert.equal(
      (await startUpload(db, next, input)).operationId,
      operations[0].operationId,
    );
    assert.equal(
      Number(
        (await db.query("SELECT count(*) FROM upload_operations"))[0].count,
      ),
      1,
    );
    assert.equal(
      Number((await db.query("SELECT count(*) FROM upload_jobs"))[0].count),
      1,
    );
    assert.deepEqual(
      await db.query(
        "SELECT previous_state,new_state FROM upload_history ORDER BY id",
      ),
      [
        { previous_state: null, new_state: "Open" },
        { previous_state: "Open", new_state: "Accepted" },
      ],
    );
    await db.destroy();
    db = database();
    await db.initialize();
    assert.deepEqual(
      await finalizeUpload(db, next, first.uploadId),
      operations[0],
    );
    await db.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [a]);
    await assert.rejects(
      () => finalizeUpload(db, next, first.uploadId),
      (e) => e.code === "forbidden",
    );
  } finally {
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "stop", "-m", "immediate"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
  }
});
