const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync, mkdirSync, existsSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const {
  claimJob,
  renewJob,
  completeJob,
  failJob,
  beginScanAttempt,
  reconcileScanAttempts,
} = require("../build/jobs");
test("lease claim, reclaim, fencing and atomic operation transitions", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-f005-jobs-"));
  const content = mkdtempSync(join(tmpdir(), "codomain-f005-content-"));
  const old = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://localhost:25469/postgres";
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
        "-p 25469 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    await db.runMigrations({ transaction: "all" });
    await db.undoLastMigration();
    await db.undoLastMigration();
    const [legacyAccount] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('legacy@example.test','hash','192.0.2.1',now()) RETURNING id",
    );
    const [legacySite] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'legacy') RETURNING id",
      [legacyAccount.id],
    );
    const [legacyUpload] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'legacy','hash','Accepted') RETURNING id",
      [legacyAccount.id, legacySite.id],
    );
    const [legacyOperation] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Pending') RETURNING id",
      [legacyUpload.id],
    );
    await db.query(
      "INSERT INTO upload_jobs(operation_id,state) VALUES ($1,'Pending')",
      [legacyOperation.id],
    );
    await db.runMigrations({ transaction: "all" });
    assert.deepEqual(
      await db.query(
        "SELECT previous_state,new_state FROM operation_history WHERE operation_id=$1",
        [legacyOperation.id],
      ),
      [{ previous_state: null, new_state: "Pending" }],
    );
    await db.query("DELETE FROM operation_history WHERE operation_id=$1", [
      legacyOperation.id,
    ]);
    await db.query("DELETE FROM upload_jobs WHERE operation_id=$1", [
      legacyOperation.id,
    ]);
    await db.query("DELETE FROM upload_operations WHERE id=$1", [
      legacyOperation.id,
    ]);
    await db.query("DELETE FROM upload_sessions WHERE id=$1", [
      legacyUpload.id,
    ]);
    const [account] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('a@example.test','hash','192.0.2.1',now()) RETURNING id",
    );
    const [site] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
      [account.id],
    );
    const [upload] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'key','hash','Accepted') RETURNING id",
      [account.id, site.id],
    );
    const [file] = await db.query(
      "INSERT INTO upload_files(upload_id,path,size,sha256,ready) VALUES ($1,'index.html',3,$2,true) RETURNING id",
      [upload.id, "a".repeat(64)],
    );
    const [op] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Pending') RETURNING id",
      [upload.id],
    );
    await db.query(
      "INSERT INTO upload_jobs(operation_id,state) VALUES ($1,'Pending')",
      [op.id],
    );
    const pair = await Promise.all([claimJob(db, 30), claimJob(db, 30)]);
    assert.equal(pair.filter(Boolean).length, 1);
    const oldClaim = pair.find(Boolean);
    const oldKey = await beginScanAttempt(db, oldClaim);
    assert.equal(await beginScanAttempt(db, oldClaim), oldKey);
    mkdirSync(join(content, oldKey));
    assert.equal(await reconcileScanAttempts(db, content), 0);
    assert.equal(await renewJob(db, oldClaim, 30), true);
    await db.query(
      "UPDATE upload_jobs SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [oldClaim.jobId],
    );
    let fresh = await claimJob(db, 30);
    assert.notEqual(fresh.leaseToken, oldClaim.leaseToken);
    const freshKey = await beginScanAttempt(db, fresh);
    mkdirSync(join(content, freshKey));
    assert.equal(await reconcileScanAttempts(db, content), 1);
    assert.equal(existsSync(join(content, oldKey)), false);
    assert.equal(existsSync(join(content, freshKey)), true);
    const sealed = {
      storageKey: freshKey,
      manifest: [
        {
          path: "index.html",
          size: 3,
          sha256: "a".repeat(64),
          fileId: file.id,
        },
      ],
    };
    assert.equal(await renewJob(db, oldClaim, 30), false);
    assert.equal(await completeJob(db, oldClaim, sealed), false);
    assert.equal(await failJob(db, oldClaim), false);
    await assert.rejects(() =>
      completeJob(db, fresh, { ...sealed, manifest: [] }),
    );
    await db.query(
      `CREATE FUNCTION reject_artifact() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test'; END $$`,
    );
    await db.query(
      "CREATE TRIGGER reject_artifact BEFORE INSERT ON sealed_artifacts FOR EACH ROW EXECUTE FUNCTION reject_artifact()",
    );
    await assert.rejects(() => completeJob(db, fresh, sealed));
    assert.equal(
      (
        await db.query("SELECT state FROM upload_operations WHERE id=$1", [
          op.id,
        ])
      )[0].state,
      "Scanning",
    );
    await db.query("DROP TRIGGER reject_artifact ON sealed_artifacts");
    await db.query(
      `CREATE FUNCTION delay_artifact() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(1); RETURN NEW; END $$`,
    );
    await db.query(
      "CREATE TRIGGER delay_artifact BEFORE INSERT ON sealed_artifacts FOR EACH ROW EXECUTE FUNCTION delay_artifact()",
    );
    await db.query(
      "UPDATE upload_jobs SET lease_expires_at=clock_timestamp()+interval '0.5 seconds' WHERE id=$1",
      [fresh.jobId],
    );
    assert.equal(await completeJob(db, fresh, sealed), false);
    assert.equal(
      Number(
        (await db.query("SELECT count(*) FROM sealed_artifacts"))[0].count,
      ),
      0,
    );
    await db.query("DROP TRIGGER delay_artifact ON sealed_artifacts");
    fresh = await claimJob(db, 30);
    sealed.storageKey = await beginScanAttempt(db, fresh);
    mkdirSync(join(content, sealed.storageKey));
    assert.equal(await reconcileScanAttempts(db, content, 1), 1);
    assert.equal(existsSync(join(content, freshKey)), false);
    assert.equal(existsSync(join(content, sealed.storageKey)), true);
    await assert.rejects(() => reconcileScanAttempts(db, content, 0), /batch/);
    // Simulate a lost response after the database has committed the artifact.
    const ambiguousDb = {
      transaction: async (fn) => {
        await db.transaction(fn);
        throw new Error("commit response lost");
      },
    };
    await assert.rejects(
      () => completeJob(ambiguousDb, fresh, sealed),
      /commit response lost/,
    );
    assert.equal(
      Number(
        (
          await db.query(
            "SELECT count(*) FROM sealed_artifacts WHERE storage_key=$1",
            [sealed.storageKey],
          )
        )[0].count,
      ),
      1,
    );
    // An unavailable database cannot authorize deletion; the committed reference protects the winner.
    await assert.rejects(() =>
      reconcileScanAttempts(
        {
          transaction: async () => {
            throw new Error("DB unavailable");
          },
        },
        content,
      ),
    );
    assert.equal(existsSync(join(content, sealed.storageKey)), true);
    await reconcileScanAttempts(db, content);
    assert.equal(existsSync(join(content, sealed.storageKey)), true);
    // A stale worker may create its directory after an earlier cleanup; the retained row is retried.
    mkdirSync(join(content, oldKey));
    await db.query(
      "UPDATE scan_attempts SET cleanup_checked_at=clock_timestamp()-interval '2 minutes' WHERE storage_key=$1",
      [oldKey],
    );
    await reconcileScanAttempts(db, content);
    assert.equal(existsSync(join(content, oldKey)), false);
    assert.equal(existsSync(join(content, sealed.storageKey)), true);
    assert.equal(await completeJob(db, fresh, sealed), false);
    assert.equal(
      (
        await db.query("SELECT state FROM upload_operations WHERE id=$1", [
          op.id,
        ])
      )[0].state,
      "Ready",
    );
    assert.equal(
      Number(
        (await db.query("SELECT count(*) FROM sealed_artifacts"))[0].count,
      ),
      1,
    );
    assert.deepEqual(
      await db.query(
        "SELECT previous_state,new_state FROM operation_history ORDER BY id",
      ),
      [
        { previous_state: null, new_state: "Pending" },
        { previous_state: "Pending", new_state: "Scanning" },
        { previous_state: "Scanning", new_state: "Ready" },
      ],
    );
    assert.equal(await claimJob(db, 30), undefined);
    const [u2] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'key2','hash','Accepted') RETURNING id",
      [account.id, site.id],
    );
    const [o2] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Pending') RETURNING id",
      [u2.id],
    );
    await db.query(
      "INSERT INTO upload_jobs(operation_id,state) VALUES ($1,'Pending')",
      [o2.id],
    );
    const failure = await claimJob(db, 30);
    assert.equal(await failJob(db, failure), true);
    assert.equal(
      (
        await db.query("SELECT state FROM upload_operations WHERE id=$1", [
          o2.id,
        ])
      )[0].state,
      "Failed",
    );
    assert.equal(await failJob(db, failure), false);
  } finally {
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "stop", "-m", "immediate"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
    rmSync(content, { recursive: true, force: true });
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
  }
});
