const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
const { Readable } = require("node:stream");
const { database } = require("../build/database");
const {
  startUpload,
  markUploadSlotReady,
  finalizeUpload,
} = require("../build/uploads");
const { writeQuarantineFile } = require("../build/upload-storage");

test(
  "worker publishes only durably sealed files after real ClamAV approval",
  { skip: process.env.F005_REAL_CLAMAV !== "1", timeout: 90000 },
  async () => {
    const dir = mkdtempSync(join(process.cwd(), ".f005-clam-test-"));
    const pg = mkdtempSync(join(tmpdir(), "codomain-f005-worker-pg-"));
    const old = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://localhost:25470/postgres";
    let db, worker;
    const container = `codomain-f005-clam-${process.pid}`;
    const hash = (x) => createHash("sha256").update(x).digest("hex");
    try {
      mkdirSync(join(dir, "db"));
      mkdirSync(join(dir, "quarantine"));
      mkdirSync(join(dir, "content"));
      writeFileSync(
        join(dir, "db", "test.ndb"),
        "QAOnly:0:*:434f444f4d41494e2d544553542d4d41524b4552\n",
      );
      const settings = readFileSync("deploy/clamd.conf", "utf8")
        .replace("LogFile /var/log/clamav/clamd.log\n", "")
        .replace("User clamav", "User root")
        .replace("MaxFileSize 512M", "MaxFileSize 1M");
      writeFileSync(
        join(dir, "clamd.conf"),
        `${settings}\nForeground yes\nTCPAddr 0.0.0.0\nDatabaseDirectory /qa/db\n`,
      );
      execFileSync(
        "docker",
        [
          "run",
          "-d",
          "--rm",
          "--name",
          container,
          "-p",
          "127.0.0.1:25471:3310",
          "-v",
          `${dir}:/qa:ro`,
          "--entrypoint",
          "clamd",
          "clamav/clamav:1.4.3",
          "-c",
          "/qa/clamd.conf",
        ],
        { stdio: "ignore" },
      );
      const net = require("node:net");
      let ready = false;
      for (let i = 0; i < 200; i++) {
        try {
          await new Promise((resolve, reject) => {
            const s = net.connect(25471, "127.0.0.1", () => {
              s.end();
              resolve();
            });
            s.on("error", reject);
          });
          ready = true;
          break;
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(ready, "ClamAV did not start");
      execFileSync("initdb", ["-D", pg, "-A", "trust", "--no-locale"], {
        stdio: "ignore",
      });
      execFileSync(
        "pg_ctl",
        [
          "-D",
          pg,
          "-o",
          "-p 25470 -h 127.0.0.1",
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
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('worker@example.test','hash','192.0.2.1',now()) RETURNING id",
      );
      const [site] = await db.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
        [account.id],
      );
      const tokenHash = hash("test-token");
      const [credential] = await db.query(
        "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
        [account.id, tokenHash],
      );
      const auth = { credentialId: credential.id, tokenHash };
      const upload = async (key, bytes) => {
        const result = await startUpload(db, auth, {
          siteId: site.id,
          requestKey: key,
          files: [
            { path: "index.html", size: bytes.length, sha256: hash(bytes) },
          ],
        });
        await writeQuarantineFile(
          join(dir, "quarantine"),
          result.uploadId,
          result.files[0].fileId,
          bytes.length,
          hash(bytes),
          Readable.from([bytes]),
        );
        await markUploadSlotReady(
          db,
          auth,
          result.uploadId,
          result.files[0].fileId,
        );
        return {
          result,
          operation: await finalizeUpload(db, auth, result.uploadId),
        };
      };
      const clean = await upload("clean", Buffer.from("hello"));
      const infected = await upload(
        "infected",
        Buffer.from("CODOMAIN-TEST-MARKER"),
      );
      const oversized = await upload("oversized", Buffer.alloc(1048577, 65));
      worker = spawn("node", ["build/worker.js"], {
        env: {
          ...process.env,
          QUARANTINE_ROOT: join(dir, "quarantine"),
          CONTENT_ROOT: join(dir, "content"),
          CLAMAV_HOST: "127.0.0.1",
          CLAMAV_PORT: "25471",
          WORKER_LEASE_SECONDS: "15",
        },
        stdio: "ignore",
      });
      let states = [];
      for (let i = 0; i < 200; i++) {
        states = await db.query(
          "SELECT state FROM upload_operations ORDER BY id",
        );
        if (
          states.length === 3 &&
          states.every((x) => ["Ready", "Failed"].includes(x.state))
        )
          break;
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.deepEqual(
        states.map((x) => x.state),
        ["Ready", "Failed", "Failed"],
      );
      const artifacts = await db.query(
        "SELECT operation_id,storage_key,manifest FROM sealed_artifacts",
      );
      assert.equal(artifacts.length, 1);
      assert.equal(
        (
          await db.query("SELECT state FROM upload_operations WHERE id=$1", [
            oversized.operation.operationId,
          ])
        )[0].state,
        "Failed",
      );
      assert.equal(artifacts[0].operation_id, clean.operation.operationId);
      assert.deepEqual(
        readFileSync(
          join(
            dir,
            "content",
            artifacts[0].storage_key,
            clean.result.files[0].fileId,
          ),
        ),
        Buffer.from("hello"),
      );
      assert.equal(
        (
          await db.query("SELECT state FROM upload_operations WHERE id=$1", [
            infected.operation.operationId,
          ])
        )[0].state,
        "Failed",
      );
    } finally {
      if (worker && worker.exitCode === null) {
        worker.kill();
        await Promise.race([
          new Promise((r) => worker.on("exit", r)),
          new Promise((r) =>
            setTimeout(() => {
              worker.kill("SIGKILL");
              r();
            }, 3000),
          ),
        ]);
      }
      if (db?.isInitialized) await db.destroy();
      try {
        execFileSync("pg_ctl", ["-D", pg, "stop", "-m", "immediate"], {
          stdio: "ignore",
        });
      } catch {}
      try {
        execFileSync("docker", ["stop", container], { stdio: "ignore" });
      } catch {}
      rmSync(pg, { recursive: true, force: true });
      rmSync(dir, { recursive: true, force: true });
      if (old === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = old;
    }
  },
);
