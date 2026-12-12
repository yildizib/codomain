const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, fork } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { Readable } = require("node:stream");
const { setTimeout: delay } = require("node:timers/promises");
const { database } = require("../build/database");
const {
  beginScanAttempt,
  claimJob,
  failJob,
  renewJob,
} = require("../build/jobs");
const {
  finalizeUpload,
  markUploadSlotReady,
  startUpload,
} = require("../build/uploads");
const { writeQuarantineFile } = require("../build/upload-storage");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function waitFor(description, find) {
  const deadline = performance.now() + 12000;
  do {
    const value = await find();
    if (value) return value;
    await delay(25);
  } while (performance.now() < deadline);
  assert.fail(`Timed out waiting for ${description}`);
}

async function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "cd-drain-"));
  const pg = join(root, "pg");
  const contentRoot = join(root, "sealed");
  const quarantineRoot = join(root, "quarantine");
  const databaseUrl = `postgresql:///postgres?host=${encodeURIComponent(root)}&port=5432`;
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = databaseUrl;
  const db = database();
  if (previousUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = previousUrl;
  const workers = [];
  const gates = [];
  const sockets = new Set();
  const scans = [];
  let pgStarted = false;
  const scanner = createServer({ allowHalfOpen: true }, (socket) => {
    const chunks = [];
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    socket.on("data", (chunk) => chunks.push(chunk));
    socket.on("end", () => scans.push({ socket, chunks }));
  });
  t.after(async () => {
    for (const worker of workers) worker.child.kill("SIGKILL");
    await Promise.all(workers.map((worker) => worker.closed));
    for (const socket of sockets) socket.destroy();
    if (scanner.listening)
      await new Promise((resolve) => scanner.close(resolve));
    for (const release of gates) await release();
    if (db.isInitialized) await db.destroy();
    if (pgStarted)
      execFileSync("pg_ctl", ["-D", pg, "stop", "-m", "immediate"]);
    rmSync(root, { recursive: true, force: true });
  });
  mkdirSync(contentRoot);
  mkdirSync(quarantineRoot);
  execFileSync("initdb", ["-D", pg, "-A", "trust", "--no-locale"]);
  execFileSync("pg_ctl", [
    "-D",
    pg,
    "-o",
    `-h '' -k '${root}' -p 5432`,
    "-l",
    join(pg, "log"),
    "start",
  ]);
  pgStarted = true;
  await db.initialize();
  await db.runMigrations({ transaction: "all" });
  scanner.listen(0, "127.0.0.1");
  await once(scanner, "listening");

  const [account] = await db.query(
    "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('drain@example.test','unused','192.0.2.1',now()) RETURNING id",
  );
  const [site] = await db.query(
    "INSERT INTO sites(account_id,name) VALUES ($1,'fixture') RETURNING id",
    [account.id],
  );
  const tokenHash = sha256("synthetic-drain-fixture");
  const [credential] = await db.query(
    "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
    [account.id, tokenHash],
  );
  const auth = { credentialId: credential.id, tokenHash };

  return {
    db,
    contentRoot,
    async upload(requestKey) {
      const bytes = Buffer.from(`<h1>Drain fixture: ${requestKey}</h1>`);
      const file = {
        path: "index.html",
        size: bytes.length,
        sha256: sha256(bytes),
      };
      const { uploadId, files } = await startUpload(db, auth, {
        siteId: site.id,
        requestKey,
        files: [file],
      });
      const [{ fileId }] = files;
      await writeQuarantineFile(
        quarantineRoot,
        uploadId,
        fileId,
        file.size,
        file.sha256,
        Readable.from([bytes]),
      );
      await markUploadSlotReady(db, auth, uploadId, fileId);
      const { operationId } = await finalizeUpload(db, auth, uploadId);
      return {
        operationId,
        manifest: [{ fileId, ...file }],
        quarantineFile: join(quarantineRoot, `${uploadId}-${fileId}`),
        bytes,
      };
    },
    startWorker(leaseSeconds = 12) {
      const name = `drain-worker-${workers.length + 1}`;
      const child = fork("build/worker.js", [], {
        execArgv: [
          "--require",
          join(__dirname, "fixtures", "observe-worker-drain.js"),
        ],
        env: {
          ...process.env,
          DATABASE_URL: `${databaseUrl}&application_name=${name}`,
          QUARANTINE_ROOT: quarantineRoot,
          CONTENT_ROOT: contentRoot,
          CLAMAV_HOST: "127.0.0.1",
          CLAMAV_PORT: String(scanner.address().port),
          WORKER_LEASE_SECONDS: String(leaseSeconds),
        },
        silent: true,
      });
      const messages = [];
      let stderr = "";
      child.on("message", (message) => messages.push(message));
      child.stderr.setEncoding("utf8").on("data", (text) => (stderr += text));
      child.stdout.resume();
      const worker = {
        name,
        child,
        messages,
        closed: once(child, "close"),
        event: (event) =>
          waitFor(event, () =>
            messages.find((message) => message.event === event),
          ),
        async stop() {
          assert.ok(child.kill("SIGTERM"));
          await this.event("signal");
        },
        async expectExit(code, signal = null) {
          assert.deepEqual(await this.closed, [code, signal], stderr);
          return stderr;
        },
      };
      workers.push(worker);
      return worker;
    },
    async scan(index, { bytes }) {
      const { socket, chunks } = await waitFor(
        `scanner request ${index}`,
        () => scans[index],
      );
      const length = Buffer.alloc(4);
      length.writeUInt32BE(bytes.length);
      assert.deepEqual(
        Buffer.concat(chunks),
        Buffer.concat([
          Buffer.from("zINSTREAM\0"),
          length,
          bytes,
          Buffer.alloc(4),
        ]),
      );
      return () => socket.end("stream: OK\0");
    },
    async gate(name, trigger, afterLock = "") {
      const key = gates.length + 1;
      const holder = db.createQueryRunner();
      await holder.connect();
      await holder.query("SELECT pg_advisory_lock($1)", [key]);
      const release = async () => {
        if (holder.isReleased) return;
        await holder.query("SELECT pg_advisory_unlock($1)", [key]);
        await holder.release();
      };
      gates.push(release);
      await db.query(`CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM pg_advisory_xact_lock(${key});
          ${afterLock}
          RETURN NEW;
        END $$;
        CREATE TRIGGER ${name} ${trigger} EXECUTE FUNCTION ${name}()`);
      return {
        release,
        entered: ({ name: worker }) =>
          waitFor(name, async () => {
            const [waiting] = await db.query(
              "SELECT pid FROM pg_stat_activity WHERE application_name=$1 AND wait_event='advisory'",
              [worker],
            );
            return waiting;
          }),
      };
    },
  };
}

async function expectJob(
  db,
  { operationId },
  state,
  history,
  hasLease = false,
) {
  assert.deepEqual(
    await db.query(
      `SELECT j.state, j.lease_token IS NOT NULL AS "hasToken",
         j.lease_expires_at IS NOT NULL AS "hasExpiry"
       FROM upload_jobs j JOIN upload_operations o ON o.id=j.operation_id
       WHERE o.id=$1 AND o.state=$2`,
      [operationId, history.at(-1)],
    ),
    [{ state, hasToken: hasLease, hasExpiry: hasLease }],
  );
  assert.deepEqual(
    (
      await db.query(
        "SELECT new_state FROM operation_history WHERE operation_id=$1 ORDER BY id",
        [operationId],
      )
    ).map((row) => row.new_state),
    history,
  );
}

async function expectCompletion({ db, contentRoot }, upload) {
  await expectJob(db, upload, "Complete", ["Pending", "Scanning", "Ready"]);
  const artifacts = await db.query(
    "SELECT storage_key,manifest FROM sealed_artifacts WHERE operation_id=$1",
    [upload.operationId],
  );
  assert.equal(artifacts.length, 1);
  const [{ storage_key, manifest }] = artifacts;
  assert.deepEqual(manifest, upload.manifest);
  const directory = join(contentRoot, storage_key);
  assert.deepEqual(
    JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")),
    upload.manifest,
  );
  assert.equal(
    sha256(readFileSync(join(directory, manifest[0].fileId))),
    manifest[0].sha256,
  );
  assert.equal(sha256(readFileSync(upload.quarantineFile)), manifest[0].sha256);
  return storage_key;
}

async function restartAndComplete(f, upload, scanIndex) {
  const worker = f.startWorker();
  const allowScan = await f.scan(scanIndex, upload);
  await worker.stop();
  allowScan();
  await worker.expectExit(0);
  return expectCompletion(f, upload);
}

const claimTrigger = `BEFORE UPDATE OF state ON upload_jobs
  FOR EACH ROW WHEN (OLD.state='Pending' AND NEW.state='Processing')`;
const cleanupTrigger =
  "BEFORE UPDATE OF cleanup_checked_at ON scan_attempts FOR EACH ROW";

async function seedOrphan(f) {
  await f.upload("orphan");
  const old = await claimJob(f.db, 60);
  const orphan = await beginScanAttempt(f.db, old);
  mkdirSync(join(f.contentRoot, orphan));
  writeFileSync(
    join(f.contentRoot, orphan, "partial"),
    "synthetic partial artifact",
  );
  assert.equal(await failJob(f.db, old), true);
  return orphan;
}

async function expectCleanupCheck(db, storageKey, checked) {
  assert.deepEqual(
    await db.query(
      "SELECT cleanup_checked_at IS NOT NULL AS checked FROM scan_attempts WHERE storage_key=$1",
      [storageKey],
    ),
    [{ checked }],
  );
}

test(
  "SIGTERM settles admitted cleanup without claiming the queued upload",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    const orphan = await seedOrphan(f);
    const queued = await f.upload("queued-during-cleanup");
    const cleanup = await f.gate("drain_cleanup", cleanupTrigger);
    const worker = f.startWorker();
    await cleanup.entered(worker);
    await worker.stop();
    await expectCleanupCheck(f.db, orphan, false);
    await cleanup.release();
    const next = await waitFor(
      "DB close or unexpected work admission",
      () => worker.messages[2],
    );
    assert.equal(next.event, "database-close");
    await worker.expectExit(0);
    assert.deepEqual(
      worker.messages.map(({ event }) => event),
      ["reconcileScanAttempts", "signal", "database-close"],
    );
    await expectJob(f.db, queued, "Pending", ["Pending"]);
    assert.equal(existsSync(join(f.contentRoot, orphan)), false);
    await expectCleanupCheck(f.db, orphan, true);
    await restartAndComplete(f, queued, 0);
  },
);

test(
  "a cleanup failure after SIGTERM exits unsuccessfully and is retryable on restart",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    const orphan = await seedOrphan(f);
    const queued = await f.upload("queued-after-cleanup-failure");
    const cleanup = await f.gate(
      "drain_failed_cleanup",
      cleanupTrigger,
      "RAISE EXCEPTION 'fixture cleanup failure';",
    );
    const worker = f.startWorker();
    await cleanup.entered(worker);
    await worker.stop();
    // The file deletion precedes the failed transaction's bookkeeping update.
    assert.equal(existsSync(join(f.contentRoot, orphan)), false);
    await expectCleanupCheck(f.db, orphan, false);
    await cleanup.release();
    const stderr = await worker.expectExit(1);
    assert.match(stderr, /Attempt reconciliation failed during shutdown/);
    assert.match(stderr, /fixture cleanup failure/);
    assert.deepEqual(
      worker.messages.map(({ event }) => event),
      ["reconcileScanAttempts", "signal", "database-close"],
    );
    await expectCleanupCheck(f.db, orphan, false);
    await expectJob(f.db, queued, "Pending", ["Pending"]);
    assert.deepEqual(readFileSync(queued.quarantineFile), queued.bytes);
    assert.deepEqual(await f.db.query("SELECT id FROM sealed_artifacts"), []);

    await f.db.query("DROP TRIGGER drain_failed_cleanup ON scan_attempts");
    await restartAndComplete(f, queued, 0);
    await expectCleanupCheck(f.db, orphan, true);
    assert.equal(existsSync(join(f.contentRoot, orphan)), false);
  },
);

test(
  "a cleanup failure while running still allows the Worker to claim and complete a job",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    const orphan = await seedOrphan(f);
    const queued = await f.upload("queued-after-running-cleanup-failure");
    const cleanup = await f.gate(
      "running_failed_cleanup",
      cleanupTrigger,
      "RAISE EXCEPTION 'fixture cleanup failure';",
    );
    const worker = f.startWorker();
    await cleanup.entered(worker);
    await cleanup.release();
    const allowScan = await f.scan(0, queued);
    await worker.stop();
    allowScan();
    const stderr = await worker.expectExit(0);
    assert.match(
      stderr,
      /Attempt reconciliation failed.*fixture cleanup failure/,
    );
    await expectCleanupCheck(f.db, orphan, false);
    await expectCompletion(f, queued);
  },
);

test(
  "SIGTERM drains an admitted claim, scan and pending renewal before DB close",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    const admitted = await f.upload("admitted");
    const queued = await f.upload("queued-during-claim");
    const claim = await f.gate("drain_claim", claimTrigger);
    // The renewal waits before locking its job row so completion can commit
    // while the renewal is still pending.
    const renewal = await f.gate(
      "drain_renewal",
      `BEFORE UPDATE OF lease_expires_at ON upload_jobs
    FOR EACH STATEMENT WHEN (current_query() LIKE 'WITH changed AS (UPDATE upload_jobs SET lease_expires_at=%')`,
    );
    const worker = f.startWorker();
    await claim.entered(worker);
    await worker.stop();
    await expectJob(f.db, admitted, "Pending", ["Pending"]);
    await claim.release();
    const allowScan = await f.scan(0, admitted);
    await renewal.entered(worker);
    allowScan();
    assert.equal((await worker.event("completion")).completed, true);
    await expectCompletion(f, admitted);
    await expectJob(f.db, queued, "Pending", ["Pending"]);
    await renewal.release();
    await worker.expectExit(0);
    assert.deepEqual(await worker.event("database-close"), {
      event: "database-close",
      renewalPending: false,
    });
    assert.deepEqual(
      worker.messages.map(({ event }) => event),
      [
        "reconcileScanAttempts",
        "claimJob",
        "signal",
        "completion",
        "database-close",
      ],
    );
    await restartAndComplete(f, queued, 1);
  },
);

test(
  "a claim failure during SIGTERM exits unsuccessfully with the upload still queued",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    const queued = await f.upload("failed-claim");
    const claim = await f.gate(
      "drain_failed_claim",
      claimTrigger,
      "RAISE EXCEPTION 'fixture claim failure';",
    );
    const worker = f.startWorker();
    await claim.entered(worker);
    await worker.stop();
    await claim.release();
    await worker.expectExit(1);
    await expectJob(f.db, queued, "Pending", ["Pending"]);
    await f.db.query("DROP TRIGGER drain_failed_claim ON upload_jobs");
    await restartAndComplete(f, queued, 0);
  },
);

test(
  "an interrupted drain leaves an incomplete scan fenced until lease recovery",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    const upload = await f.upload("interrupted");
    const worker = f.startWorker(6);
    await f.scan(0, upload);
    await worker.stop();
    assert.ok(worker.child.kill("SIGKILL"));
    await worker.expectExit(null, "SIGKILL");
    assert.equal(
      worker.messages.some(({ event }) => event === "database-close"),
      false,
    );
    await expectJob(f.db, upload, "Processing", ["Pending", "Scanning"], true);
    const [old] = await f.db.query(
      `SELECT j.id AS "jobId", j.lease_token AS "leaseToken", a.storage_key
     FROM upload_jobs j JOIN scan_attempts a ON a.job_id=j.id WHERE j.operation_id=$1`,
      [upload.operationId],
    );
    assert.equal(existsSync(join(f.contentRoot, old.storage_key)), true);
    assert.deepEqual(await f.db.query("SELECT id FROM sealed_artifacts"), []);
    assert.equal(await claimJob(f.db, 12), undefined);
    const restarted = f.startWorker();
    const allowScan = await f.scan(1, upload);
    const [current] = await f.db.query(
      "SELECT lease_token FROM upload_jobs WHERE operation_id=$1",
      [upload.operationId],
    );
    assert.notEqual(current.lease_token, old.leaseToken);
    assert.equal(await renewJob(f.db, old, 12), false);
    assert.equal(
      await failJob(f.db, { ...old, operationId: upload.operationId }),
      false,
    );
    await restarted.stop();
    allowScan();
    await restarted.expectExit(0);
    assert.notEqual(await expectCompletion(f, upload), old.storage_key);
    assert.equal(existsSync(join(f.contentRoot, old.storage_key)), false);
  },
);
