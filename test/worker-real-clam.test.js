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
    let db, worker, previewServer;
    const caddyName = `codomain-f005-e2e-caddy-${process.pid}`;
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
        "SELECT id,operation_id,storage_key,manifest FROM sealed_artifacts",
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
      await db.query(
        "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ('preview-owner',$1,now()+interval '1 hour')",
        [account.id],
      );
      Object.assign(process.env, {
        PREVIEW_BASE_DOMAIN: "preview.example.net",
        SERVICE_HOST: "service.example.com",
        PLATFORM_BASE_DOMAIN: "sites.example.com",
        CONTENT_ROOT: join(dir, "content"),
        PREVIEW_LISTEN_HOST: "0.0.0.0",
        PREVIEW_PORT: "25472",
      });
      const {
        issuePreview,
        revokePreview,
        startPreviewServer,
      } = require("../build/preview");
      const preview = await issuePreview(db, "preview-owner", artifacts[0].id);
      assert.ok(preview);
      previewServer = startPreviewServer(db);
      await new Promise((resolve) => previewServer.once("listening", resolve));
      const previewHost = new URL(preview.url).hostname;
      execFileSync(
        "openssl",
        [
          "req",
          "-x509",
          "-newkey",
          "rsa:2048",
          "-nodes",
          "-keyout",
          join(dir, "key.pem"),
          "-out",
          join(dir, "cert.pem"),
          "-days",
          "1",
          "-subj",
          `/CN=${previewHost}`,
          "-addext",
          `subjectAltName=DNS:${previewHost}`,
        ],
        { stdio: "ignore" },
      );
      writeFileSync(
        join(dir, "Caddyfile"),
        `:8443 {\n tls /qa/cert.pem /qa/key.pem\n reverse_proxy host.docker.internal:25472\n}\n`,
      );
      execFileSync(
        "docker",
        [
          "run",
          "-d",
          "--rm",
          "--name",
          caddyName,
          "-p",
          "127.0.0.1:25473:8443",
          "-v",
          `${dir}:/qa:ro`,
          "caddy:2.10.2-alpine",
          "caddy",
          "run",
          "--config",
          "/qa/Caddyfile",
        ],
        { stdio: "ignore" },
      );
      const ca = readFileSync(join(dir, "cert.pem"));
      const get = (path, cookie) =>
        new Promise((resolve, reject) => {
          const req = require("node:https").get(
            {
              hostname: previewHost,
              port: 25473,
              path,
              ca,
              lookup: (_n, opts, cb) =>
                opts.all
                  ? cb(null, [{ address: "127.0.0.1", family: 4 }])
                  : cb(null, "127.0.0.1", 4),
              headers: cookie ? { cookie } : {},
            },
            (res) => {
              const chunks = [];
              res.on("data", (c) => chunks.push(c));
              res.on("end", () =>
                resolve({
                  status: res.statusCode,
                  headers: res.headers,
                  body: Buffer.concat(chunks).toString(),
                }),
              );
            },
          );
          req.on("error", reject);
        });
      let open;
      for (let i = 0; i < 100; i++) {
        try {
          open = await get(new URL(preview.url).pathname);
          break;
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.equal(open.status, 303);
      const cookie = open.headers["set-cookie"][0];
      assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
      assert.doesNotMatch(cookie, /Domain=/i);
      assert.equal((await get("/", cookie)).body, "hello");
      await db.query(
        "UPDATE previews SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
        [preview.id],
      );
      assert.equal((await get("/", cookie)).status, 404);
      await db.query(
        "UPDATE previews SET expires_at=clock_timestamp()+interval '1 hour' WHERE id=$1",
        [preview.id],
      );
      assert.equal(await revokePreview(db, "preview-owner", preview.id), true);
      assert.equal((await get("/", cookie)).status, 404);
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
      try {
        execFileSync("docker", ["stop", caddyName], { stdio: "ignore" });
      } catch {}
      if (previewServer)
        await new Promise((resolve) => previewServer.close(resolve));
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
