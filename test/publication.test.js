const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const {
  requestPublication,
  applyPublication,
} = require("../build/publication");

test("approval binds targets and artifact and applies exactly once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-publication-"));
  process.env.DATABASE_URL = "postgres://localhost:25468/postgres";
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
        "-p 25468 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    await db.runMigrations({ transaction: "all" });
    const [account] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('a@example.test','x','127.0.0.1',now()) RETURNING id",
    );
    const [site] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
      [account.id],
    );
    const [credential] = await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
      [account.id, "a".repeat(64)],
    );
    const auth = { credentialId: credential.id, tokenHash: "a".repeat(64) };
    const [domain] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'a.example.test','platform','Active') RETURNING id",
      [account.id, site.id],
    );
    const [upload] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'u','x','Accepted') RETURNING id",
      [account.id, site.id],
    );
    const [operation] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
      [upload.id],
    );
    const [artifact] = await db.query(
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'storage',$2::jsonb) RETURNING id",
      [
        operation.id,
        JSON.stringify([{ path: "index.html", sha256: "b".repeat(64) }]),
      ],
    );
    const first = await requestPublication(
      db,
      auth,
      site.id,
      artifact.id,
      "one",
    );
    assert.deepEqual(
      await requestPublication(db, auth, site.id, artifact.id, "one"),
      first,
    );
    await assert.rejects(
      () => applyPublication(db, auth, first.id, site.id, artifact.id),
      (e) => e.code === "not_approved",
    );
    await db.query(
      "UPDATE publication_approvals SET state='Approved',decided_by=$1,decided_at=now() WHERE id=$2",
      [account.id, first.id],
    );
    await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'b.example.test','platform','Active')",
      [account.id, site.id],
    );
    await assert.rejects(
      () => applyPublication(db, auth, first.id, site.id, artifact.id),
      (e) => e.code === "conflict",
    );
    assert.equal(
      (
        await db.query("SELECT current_version_id FROM sites WHERE id=$1", [
          site.id,
        ])
      )[0].current_version_id,
      null,
    );
    const second = await requestPublication(
      db,
      auth,
      site.id,
      artifact.id,
      "two",
    );
    await db.query(
      "UPDATE publication_approvals SET state='Approved',decided_by=$1,decided_at=now() WHERE id=$2",
      [account.id, second.id],
    );
    const [a, b] = await Promise.all([
      applyPublication(db, auth, second.id, site.id, artifact.id),
      applyPublication(db, auth, second.id, site.id, artifact.id),
    ]);
    assert.deepEqual(a, b);
    assert.equal(
      (await db.query("SELECT count(*)::int AS n FROM site_versions"))[0].n,
      1,
    );
    assert.equal(
      (await db.query("SELECT count(*)::int AS n FROM publications"))[0].n,
      2,
    );
    assert.equal(
      (await db.query("SELECT count(*)::int AS n FROM publication_history"))[0]
        .n,
      2,
    );
    assert.equal(
      (
        await db.query("SELECT state FROM publications WHERE domain_id=$1", [
          domain.id,
        ])
      )[0].state,
      "Online",
    );
    await db.query("UPDATE mcp_credentials SET state='Revoked' WHERE id=$1", [
      credential.id,
    ]);
    await assert.rejects(
      () => applyPublication(db, auth, second.id, site.id, artifact.id),
      (e) => e.code === "forbidden",
    );
  } finally {
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
