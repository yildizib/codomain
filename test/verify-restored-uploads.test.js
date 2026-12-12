const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  statSync,
  rmSync,
  symlinkSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const { verifyRestoredUploads } = require("../build/verify-restored-uploads");

test("restored uploads require consistent read-only durable references", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "restore-uploads-"));
  const pg = join(root, "pg");
  const quarantine = join(root, "quarantine");
  const content = join(root, "content");
  mkdirSync(pg);
  mkdirSync(quarantine, { mode: 0o700 });
  mkdirSync(content, { mode: 0o700 });
  const old = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://localhost:29659/postgres";
  let db;
  let started = false;
  try {
    execFileSync("initdb", ["-D", pg, "-A", "trust", "--no-locale"], {
      stdio: "ignore",
    });
    execFileSync(
      "pg_ctl",
      [
        "-D",
        pg,
        "-o",
        "-p 29659 -h 127.0.0.1",
        "-l",
        join(root, "pg.log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    started = true;
    db = database();
    await db.initialize();
    await db.runMigrations({ transaction: "all" });
    const [account] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip) VALUES ('fixture@example.test','hash','192.0.2.1') RETURNING id",
    );
    const [site] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'fixture') RETURNING id",
      [account.id],
    );
    const hash = (data) => createHash("sha256").update(data).digest("hex");
    async function fixture(key, payload) {
      const [upload] = await db.query(
        "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,$3,'hash','Accepted') RETURNING id",
        [account.id, site.id, key],
      );
      const [file] = await db.query(
        "INSERT INTO upload_files(upload_id,path,size,sha256,ready) VALUES ($1,'index.html',$2,$3,true) RETURNING id",
        [upload.id, payload.length, hash(payload)],
      );
      const [op] = await db.query(
        "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Pending') RETURNING id",
        [upload.id],
      );
      const [job] = await db.query(
        "INSERT INTO upload_jobs(operation_id,state) VALUES ($1,'Pending') RETURNING id",
        [op.id],
      );
      const filePath = join(quarantine, `${upload.id}-${file.id}`);
      writeFileSync(filePath, payload, { mode: 0o600 });
      return {
        upload,
        file,
        op,
        job,
        filePath,
        payload,
        manifest: [
          {
            fileId: file.id,
            path: "index.html",
            size: payload.length,
            sha256: hash(payload),
          },
        ],
      };
    }
    async function assertRejectedWithoutMutation(filePath, message) {
      const snapshot = async () => ({
        uploads: await db.query("SELECT * FROM upload_sessions ORDER BY id"),
        files: await db.query("SELECT * FROM upload_files ORDER BY id"),
        operations: await db.query(
          "SELECT * FROM upload_operations ORDER BY id",
        ),
        jobs: await db.query("SELECT * FROM upload_jobs ORDER BY id"),
        history: await db.query("SELECT * FROM operation_history ORDER BY id"),
        quarantine: readdirSync(quarantine).sort(),
        content: readdirSync(content).sort(),
        bytes: readFileSync(filePath),
        mode: statSync(filePath).mode,
        modified: statSync(filePath).mtimeMs,
        changed: statSync(filePath).ctimeMs,
      });
      const before = await snapshot();
      await assert.rejects(
        verifyRestoredUploads(db, quarantine, content),
        message,
      );
      assert.deepEqual(await snapshot(), before);
    }
    async function removeFixture(f) {
      if (f.op) {
        await db.query("DELETE FROM upload_jobs WHERE operation_id=$1", [
          f.op.id,
        ]);
        await db.query("DELETE FROM operation_history WHERE operation_id=$1", [
          f.op.id,
        ]);
        await db.query("DELETE FROM upload_operations WHERE id=$1", [f.op.id]);
      }
      await db.query("DELETE FROM upload_files WHERE upload_id=$1", [
        f.upload.id,
      ]);
      await db.query("DELETE FROM upload_sessions WHERE id=$1", [f.upload.id]);
      rmSync(f.filePath);
    }
    await t.test(
      "accepted upload with missing operation is rejected without mutation",
      async () => {
        const f = await fixture("missing-operation", Buffer.from("ordinary"));
        await db.query("DELETE FROM upload_jobs WHERE operation_id=$1", [
          f.op.id,
        ]);
        await db.query("DELETE FROM operation_history WHERE operation_id=$1", [
          f.op.id,
        ]);
        await db.query("DELETE FROM upload_operations WHERE id=$1", [f.op.id]);
        f.op = undefined;
        await assertRejectedWithoutMutation(f.filePath, /Missing upload links/);
        await removeFixture(f);
      },
    );
    await t.test(
      "accepted upload with missing job is rejected without mutation",
      async () => {
        const f = await fixture("missing-job", Buffer.from("ordinary"));
        await db.query("DELETE FROM upload_jobs WHERE operation_id=$1", [
          f.op.id,
        ]);
        await assertRejectedWithoutMutation(f.filePath, /Missing upload links/);
        await removeFixture(f);
      },
    );
    await t.test(
      "incompatible operation and job states are rejected without mutation",
      async () => {
        const f = await fixture("mismatched-states", Buffer.from("ordinary"));
        await db.query(
          "UPDATE upload_operations SET state='Scanning' WHERE id=$1",
          [f.op.id],
        );
        await assertRejectedWithoutMutation(f.filePath, /Invalid upload state/);
        await db.query(
          "UPDATE upload_operations SET state='Pending' WHERE id=$1",
          [f.op.id],
        );
        await db.query(
          "UPDATE upload_jobs SET state='Processing',lease_token='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',lease_expires_at=now()+interval '1 day' WHERE id=$1",
          [f.job.id],
        );
        await assertRejectedWithoutMutation(f.filePath, /Invalid upload state/);
        await removeFixture(f);
      },
    );
    const pending = await fixture("pending", Buffer.from("abc"));
    const scanning = await fixture("scanning", Buffer.alloc(0));
    await db.query(
      "UPDATE upload_operations SET state='Scanning' WHERE id=$1",
      [scanning.op.id],
    );
    await db.query(
      "UPDATE upload_jobs SET state='Processing',lease_token='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',lease_expires_at=now()-interval '1 day' WHERE id=$1",
      [scanning.job.id],
    );
    const ready = await fixture("ready", Buffer.from("sealed"));
    const storageKey = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    const artifactDir = join(content, storageKey);
    mkdirSync(artifactDir, { mode: 0o700 });
    writeFileSync(join(artifactDir, ready.file.id), ready.payload, {
      mode: 0o600,
    });
    writeFileSync(
      join(artifactDir, "manifest.json"),
      JSON.stringify(ready.manifest),
      { mode: 0o600 },
    );
    await db.query("UPDATE upload_operations SET state='Ready' WHERE id=$1", [
      ready.op.id,
    ]);
    await db.query("UPDATE upload_jobs SET state='Complete' WHERE id=$1", [
      ready.job.id,
    ]);
    await db.query(
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,$2,$3)",
      [ready.op.id, storageKey, JSON.stringify(ready.manifest)],
    );
    const before = await db.query(
      "SELECT state,lease_token,lease_expires_at FROM upload_jobs ORDER BY id",
    );
    await verifyRestoredUploads(db, quarantine, content);
    await verifyRestoredUploads(
      {
        transaction: (isolation, callback) =>
          db.transaction(isolation, async (manager) => {
            const [settings] = await manager.query(
              "SELECT current_setting('transaction_read_only') AS readonly, current_setting('transaction_isolation') AS isolation",
            );
            // The verifier sets READ ONLY inside the callback, before its first data query.
            assert.equal(settings.isolation, "repeatable read");
            const query = manager.query.bind(manager);
            let checked = false;
            manager.query = async (sql, params) => {
              if (!checked && sql.startsWith("SELECT u.id")) {
                checked = true;
                const [state] = await query(
                  "SELECT current_setting('transaction_read_only') AS readonly",
                );
                assert.equal(state.readonly, "on");
                await query("SAVEPOINT readonly_probe");
                await assert.rejects(
                  query("UPDATE upload_jobs SET state=state WHERE id=$1", [
                    scanning.job.id,
                  ]),
                );
                await query("ROLLBACK TO SAVEPOINT readonly_probe");
              }
              return query(sql, params);
            };
            await callback(manager);
            assert.equal(checked, true);
          }),
      },
      quarantine,
      content,
    );
    assert.deepEqual(
      await db.query(
        "SELECT state,lease_token,lease_expires_at FROM upload_jobs ORDER BY id",
      ),
      before,
    );
    await db.query(
      "UPDATE upload_jobs SET lease_expires_at=now()+interval '1 day' WHERE id=$1",
      [scanning.job.id],
    );
    await verifyRestoredUploads(db, quarantine, content);
    for (const value of ["infinity", "-infinity"]) {
      await db.query(
        "UPDATE upload_jobs SET lease_expires_at=$2::timestamptz WHERE id=$1",
        [scanning.job.id, value],
      );
      await assert.rejects(verifyRestoredUploads(db, quarantine, content));
    }
    await db.query(
      "UPDATE upload_jobs SET lease_expires_at=now()+interval '1 day' WHERE id=$1",
      [scanning.job.id],
    );
    await db.query("UPDATE upload_jobs SET lease_token=NULL WHERE id=$1", [
      scanning.job.id,
    ]);
    await assert.rejects(verifyRestoredUploads(db, quarantine, content));
    await db.query(
      "UPDATE upload_jobs SET lease_token='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' WHERE id=$1",
      [scanning.job.id],
    );
    await db.query(
      "UPDATE sealed_artifacts SET manifest='[]'::jsonb WHERE operation_id=$1",
      [ready.op.id],
    );
    await assert.rejects(verifyRestoredUploads(db, quarantine, content));
    await db.query(
      "UPDATE sealed_artifacts SET manifest=$2 WHERE operation_id=$1",
      [ready.op.id, JSON.stringify(ready.manifest)],
    );
    writeFileSync(pending.filePath, "xyz");
    await assert.rejects(verifyRestoredUploads(db, quarantine, content));
    writeFileSync(pending.filePath, pending.payload);
    rmSync(scanning.filePath);
    await assert.rejects(verifyRestoredUploads(db, quarantine, content));
    symlinkSync(pending.filePath, scanning.filePath);
    await assert.rejects(verifyRestoredUploads(db, quarantine, content));
    rmSync(scanning.filePath);
    writeFileSync(scanning.filePath, scanning.payload, { mode: 0o600 });
    writeFileSync(join(artifactDir, "manifest.json"), "[]");
    await assert.rejects(verifyRestoredUploads(db, quarantine, content));
    writeFileSync(
      join(artifactDir, "manifest.json"),
      JSON.stringify(ready.manifest),
    );
    writeFileSync(join(artifactDir, ready.file.id), "broken");
    await assert.rejects(verifyRestoredUploads(db, quarantine, content));
    writeFileSync(join(artifactDir, ready.file.id), ready.payload);
    await db.query("UPDATE upload_files SET path='index�.html' WHERE id=$1", [
      ready.file.id,
    ]);
    ready.manifest[0].path = "index�.html";
    const originalManifest = JSON.stringify(ready.manifest);
    await db.query(
      "UPDATE sealed_artifacts SET manifest=$2 WHERE operation_id=$1",
      [ready.op.id, originalManifest],
    );
    const encoded = Buffer.from(originalManifest);
    const replacement = encoded.indexOf(Buffer.from("�"));
    assert.ok(replacement >= 0);
    const malformed = Buffer.concat([
      encoded.subarray(0, replacement),
      Buffer.from([0xff]),
      encoded.subarray(replacement + 3),
    ]);
    writeFileSync(join(artifactDir, "manifest.json"), malformed);
    await assert.rejects(verifyRestoredUploads(db, quarantine, content));
    writeFileSync(join(artifactDir, "manifest.json"), originalManifest);
    const largeFiles = await db.query(
      "INSERT INTO upload_files(upload_id,path,size,sha256,ready) SELECT $1,repeat('界',1018)||lpad(n::text,4,'0'),0,$2,true FROM generate_series(1,699) n RETURNING id::text,path",
      [ready.upload.id, hash(Buffer.alloc(0))],
    );
    const largeManifest = ready.manifest.concat(
      largeFiles.map((file) => ({
        fileId: file.id,
        path: file.path,
        size: 0,
        sha256: hash(Buffer.alloc(0)),
      })),
    );
    for (const file of largeFiles)
      writeFileSync(join(artifactDir, file.id), "", { mode: 0o600 });
    const serialized = JSON.stringify(largeManifest);
    assert.ok(Buffer.byteLength(serialized) > 2_000_000);
    await db.query(
      "UPDATE sealed_artifacts SET manifest=$2 WHERE operation_id=$1",
      [ready.op.id, serialized],
    );
    writeFileSync(join(artifactDir, "manifest.json"), serialized);
    await verifyRestoredUploads(db, quarantine, content);
    await db.query("DELETE FROM sealed_artifacts WHERE operation_id=$1", [
      ready.op.id,
    ]);
    await assert.rejects(verifyRestoredUploads(db, quarantine, content));
  } finally {
    if (db?.isInitialized) await db.destroy();
    if (started)
      execFileSync("pg_ctl", ["-D", pg, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
    rmSync(root, { recursive: true, force: true });
  }
});
