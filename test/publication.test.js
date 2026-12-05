const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const {
  requestPublication,
  applyPublication,
  decidePublication,
} = require("../build/publication");

test("approval binds targets and artifact and applies exactly once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-publication-"));
  process.env.DATABASE_URL = "postgres://localhost:25468/postgres";
  let db, live, caddyDir;
  const caddyName = `codomain-f006-caddy-${process.pid}`;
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
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',$2::jsonb) RETURNING id",
      [
        operation.id,
        JSON.stringify([
          { path: "index.html", fileId: "1", size: 5, sha256: "b".repeat(64) },
        ]),
      ],
    );
    const first = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "one",
    );
    assert.deepEqual(
      await requestPublication(db, auth, site.id, operation.id, "one"),
      first,
    );
    await assert.rejects(
      () => applyPublication(db, auth, first.id, site.id, operation.id),
      (e) => e.code === "not_approved",
    );
    const sessionHash = "c".repeat(64);
    await db.query(
      "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
      [sessionHash, account.id],
    );
    assert.equal(
      await decidePublication(db, sessionHash, first.id, "Approved"),
      true,
    );
    await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'b.example.test','platform','Active')",
      [account.id, site.id],
    );
    await assert.rejects(
      () => applyPublication(db, auth, first.id, site.id, operation.id),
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
      operation.id,
      "two",
    );
    assert.equal(
      await decidePublication(db, sessionHash, second.id, "Approved"),
      true,
    );
    const [a, b] = await Promise.all([
      applyPublication(db, auth, second.id, site.id, operation.id),
      applyPublication(db, auth, second.id, site.id, operation.id),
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
    const third = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "three",
    );
    assert.equal(
      await decidePublication(db, sessionHash, third.id, "Approved"),
      true,
    );
    const [uploadB] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'u2','y','Accepted') RETURNING id",
      [account.id, site.id],
    );
    const [operationB] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
      [uploadB.id],
    );
    await db.query(
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',$2::jsonb)",
      [
        operationB.id,
        JSON.stringify([
          { path: "index.html", fileId: "2", size: 7, sha256: "d".repeat(64) },
        ]),
      ],
    );
    await assert.rejects(
      () => applyPublication(db, auth, third.id, site.id, operationB.id),
      (e) => e.code === "conflict",
    );
    assert.equal(
      (
        await db.query("SELECT current_version_id FROM sites WHERE id=$1", [
          site.id,
        ])
      )[0].current_version_id,
      a.versionId,
    );
    assert.deepEqual(
      (
        await db.query(
          "SELECT previous_state,new_state,source FROM approval_history WHERE approval_id=$1 ORDER BY id",
          [second.id],
        )
      ).map((x) => [x.previous_state, x.new_state, x.source]),
      [
        [null, "Pending", "mcp"],
        ["Pending", "Approved", "dashboard"],
        ["Approved", "Consumed", "mcp"],
      ],
    );
    assert.deepEqual(
      (
        await db.query(
          "SELECT previous_state,new_state,previous_version_id FROM publication_history WHERE approval_id=$1",
          [second.id],
        )
      ).map((x) => [x.previous_state, x.new_state, x.previous_version_id]),
      [
        [null, "Online", null],
        [null, "Online", null],
      ],
    );
    const expired = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "expired",
    );
    await db.query(
      "UPDATE publication_approvals SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [expired.id],
    );
    assert.equal(
      await decidePublication(db, sessionHash, expired.id, "Approved"),
      false,
    );
    await db.query(
      "UPDATE publication_approvals SET state='Approved' WHERE id=$1",
      [expired.id],
    );
    await assert.rejects(
      () => applyPublication(db, auth, expired.id, site.id, operation.id),
      (e) => e.code === "not_approved",
    );
    const waiting = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "waiting-session",
    );
    await db.query(
      "UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE token_hash=$1",
      [sessionHash],
    );
    const locker = db.createQueryRunner();
    await locker.connect();
    await locker.startTransaction();
    try {
      await locker.query(
        "SELECT id FROM publication_approvals WHERE id=$1 FOR UPDATE",
        [waiting.id],
      );
      const decision = decidePublication(
        db,
        sessionHash,
        waiting.id,
        "Approved",
      );
      await new Promise((resolve) => setTimeout(resolve, 2200));
      await locker.commitTransaction();
      assert.equal(await decision, false);
    } finally {
      if (locker.isTransactionActive) await locker.rollbackTransaction();
      await locker.release();
    }
    assert.equal(
      (
        await db.query("SELECT state FROM publication_approvals WHERE id=$1", [
          waiting.id,
        ])
      )[0].state,
      "Pending",
    );
    assert.deepEqual(
      (
        await db.query(
          "SELECT new_state FROM approval_history WHERE approval_id=$1 ORDER BY id",
          [waiting.id],
        )
      ).map((x) => x.new_state),
      ["Pending"],
    );
    await db.query(
      "UPDATE sessions SET expires_at=clock_timestamp()+interval '1 hour' WHERE token_hash=$1",
      [sessionHash],
    );
    // Real PostgreSQL lookup and trusted local TLS through Caddy, when requested.
    if (process.env.PUBLICATION_TEST_CADDY === "1") {
      const { startLiveServer } = require("../build/live");
      const contentRoot = join(dir, "content");
      mkdirSync(join(contentRoot, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"), {
        recursive: true,
      });
      writeFileSync(
        join(contentRoot, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "1"),
        "hello",
      );
      process.env.CONTENT_ROOT = contentRoot;
      process.env.LIVE_LISTEN_HOST = "0.0.0.0";
      process.env.LIVE_PORT = "25470";
      live = startLiveServer(db);
      await new Promise((resolve) => live.once("listening", resolve));
      caddyDir = mkdtempSync(join(process.cwd(), ".f006-caddy-"));
      execFileSync(
        "openssl",
        [
          "req",
          "-x509",
          "-newkey",
          "rsa:2048",
          "-nodes",
          "-keyout",
          join(caddyDir, "key.pem"),
          "-out",
          join(caddyDir, "cert.pem"),
          "-days",
          "1",
          "-subj",
          "/CN=a.example.test",
          "-addext",
          "subjectAltName=DNS:a.example.test",
        ],
        { stdio: "ignore" },
      );
      writeFileSync(
        join(caddyDir, "Caddyfile"),
        "{\n admin off\n}\na.example.test:443 {\n tls /fixture/cert.pem /fixture/key.pem\n reverse_proxy host.docker.internal:25470\n}\n",
      );
      execFileSync(
        "docker",
        [
          "run",
          "-d",
          "--name",
          caddyName,
          "-p",
          "127.0.0.1:25469:443",
          "-v",
          `${caddyDir}:/fixture:ro`,
          "caddy:2.10.2-alpine",
          "caddy",
          "run",
          "--config",
          "/fixture/Caddyfile",
        ],
        { stdio: "ignore" },
      );
      const curl = () =>
        new Promise((resolve, reject) => {
          require("node:child_process").execFile(
            "curl",
            [
              "--silent",
              "--show-error",
              "--fail",
              "--noproxy",
              "*",
              "--cacert",
              join(caddyDir, "cert.pem"),
              "--resolve",
              "a.example.test:25469:127.0.0.1",
              "https://a.example.test:25469/",
            ],
            { timeout: 2000 },
            (error, stdout) => (error ? reject(error) : resolve(stdout)),
          );
        });
      let output;
      for (let attempt = 0; attempt < 40; attempt++) {
        try {
          output = await curl();
          break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      if (!output)
        console.error(
          require("node:child_process").spawnSync(
            "docker",
            ["logs", caddyName],
            { encoding: "utf8" },
          ).stderr,
        );
      assert.equal(output, "hello");
      const beforeHash = require("node:crypto")
        .createHash("sha256")
        .update(output)
        .digest("hex");
      await assert.rejects(
        () => applyPublication(db, auth, third.id, site.id, operationB.id),
        (e) => e.code === "conflict",
      );
      const afterHash = require("node:crypto")
        .createHash("sha256")
        .update(await curl())
        .digest("hex");
      assert.equal(afterHash, beforeHash);
      await db.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [
        account.id,
      ]);
      assert.equal(await curl(), "hello");
      await db.query("UPDATE accounts SET status='Active' WHERE id=$1", [
        account.id,
      ]);
    }
    await db.query("UPDATE mcp_credentials SET state='Revoked' WHERE id=$1", [
      credential.id,
    ]);
    await assert.rejects(
      () => applyPublication(db, auth, second.id, site.id, operation.id),
      (e) => e.code === "forbidden",
    );
  } finally {
    if (process.env.PUBLICATION_TEST_CADDY === "1") {
      try {
        execFileSync("docker", ["rm", "-f", caddyName], { stdio: "ignore" });
      } catch {}
    }
    if (caddyDir) rmSync(caddyDir, { recursive: true, force: true });
    if (live) await new Promise((resolve) => live.close(resolve));
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
