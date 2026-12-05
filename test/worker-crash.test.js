const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { mkdtempSync, mkdirSync, existsSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
const { Readable } = require("node:stream");
const net = require("node:net");
const { database } = require("../build/database");
const {
  startUpload,
  markUploadSlotReady,
  finalizeUpload,
} = require("../build/uploads");
const { writeQuarantineFile } = require("../build/upload-storage");
test(
  "crashed scan attempt is reclaimed and only its namespace removed",
  { timeout: 30000 },
  async () => {
    const pg = mkdtempSync(join(tmpdir(), "codomain-f005-crash-pg-"));
    const root = mkdtempSync(join(tmpdir(), "codomain-f005-crash-data-"));
    mkdirSync(join(root, "q"));
    mkdirSync(join(root, "c"));
    const old = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://localhost:25479/postgres";
    let db, worker;
    let connections = 0;
    const scanner = net.createServer({ allowHalfOpen: true }, (socket) => {
      const index = ++connections;
      let bytes = Buffer.alloc(0);
      socket.on("error", () => {});
      socket.on("data", (chunk) => {
        bytes = Buffer.concat([bytes, chunk]);
        if (
          index > 1 &&
          bytes.length >= 14 &&
          bytes.subarray(-4).equals(Buffer.alloc(4))
        )
          socket.end("stream: OK\0");
      });
    });
    await new Promise((resolve) => scanner.listen(25480, "127.0.0.1", resolve));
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
          "-p 25479 -h 127.0.0.1",
          "-l",
          join(pg, "log"),
          "start",
        ],
        { stdio: "ignore" },
      );
      db = database();
      await db.initialize();
      await db.runMigrations({ transaction: "all" });
      const [account] = await db.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('crash@example.test','hash','192.0.2.1',now()) RETURNING id",
      );
      const [site] = await db.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
        [account.id],
      );
      const hash = (x) => createHash("sha256").update(x).digest("hex");
      const tokenHash = hash("test");
      const [credential] = await db.query(
        "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
        [account.id, tokenHash],
      );
      const auth = { credentialId: credential.id, tokenHash };
      const bytes = Buffer.from("healthy");
      const upload = await startUpload(db, auth, {
        siteId: site.id,
        requestKey: "crash",
        files: [
          { path: "index.html", size: bytes.length, sha256: hash(bytes) },
        ],
      });
      await writeQuarantineFile(
        join(root, "q"),
        upload.uploadId,
        upload.files[0].fileId,
        bytes.length,
        hash(bytes),
        Readable.from([bytes]),
      );
      await markUploadSlotReady(
        db,
        auth,
        upload.uploadId,
        upload.files[0].fileId,
      );
      const operation = await finalizeUpload(db, auth, upload.uploadId);
      const env = {
        ...process.env,
        QUARANTINE_ROOT: join(root, "q"),
        CONTENT_ROOT: join(root, "c"),
        CLAMAV_HOST: "127.0.0.1",
        CLAMAV_PORT: "25480",
        WORKER_LEASE_SECONDS: "15",
      };
      worker = spawn("node", ["build/worker.js"], { env, stdio: "ignore" });
      let attempts = [];
      for (let i = 0; i < 150; i++) {
        attempts = await db.query(
          "SELECT storage_key FROM scan_attempts ORDER BY id",
        );
        if (
          attempts.length &&
          existsSync(join(root, "c", attempts[0].storage_key)) &&
          connections > 0
        )
          break;
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.equal(attempts.length, 1);
      const loser = attempts[0].storage_key;
      assert.ok(existsSync(join(root, "c", loser)));
      worker.kill("SIGKILL");
      await new Promise((resolve) => worker.on("exit", resolve));
      await db.query(
        "UPDATE upload_jobs SET lease_expires_at=clock_timestamp()-interval '1 second'",
      );
      worker = spawn("node", ["build/worker.js"], { env, stdio: "ignore" });
      let artifacts = [];
      for (let i = 0; i < 200; i++) {
        artifacts = await db.query(
          "SELECT storage_key FROM sealed_artifacts WHERE operation_id=$1",
          [operation.operationId],
        );
        if (artifacts.length) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.equal(artifacts.length, 1);
      assert.notEqual(artifacts[0].storage_key, loser);
      assert.equal(existsSync(join(root, "c", loser)), false);
      assert.equal(existsSync(join(root, "c", artifacts[0].storage_key)), true);
      assert.equal(
        Number(
          (
            await db.query(
              "SELECT count(*) FROM upload_jobs WHERE operation_id=$1",
              [operation.operationId],
            )
          )[0].count,
        ),
        1,
      );
    } finally {
      if (worker && worker.exitCode === null) {
        worker.kill("SIGKILL");
        await new Promise((resolve) => worker.on("exit", resolve));
      }
      scanner.close();
      if (db?.isInitialized) await db.destroy();
      try {
        execFileSync("pg_ctl", ["-D", pg, "stop", "-m", "immediate"], {
          stdio: "ignore",
        });
      } catch {}
      rmSync(pg, { recursive: true, force: true });
      rmSync(root, { recursive: true, force: true });
      if (old === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = old;
    }
  },
);
