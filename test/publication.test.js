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
  offlinePublication,
} = require("../build/publication");

test("approval binds targets and artifact and applies exactly once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-publication-"));
  process.env.DATABASE_URL = "postgres://localhost:28568/postgres";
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
        "-p 28568 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    const allMigrations = db.migrations;
    db.migrations = allMigrations.filter(
      (m) => !m.constructor.name.startsWith("RollbackOutcomes"),
    );
    await db.runMigrations({ transaction: "all" });
    db.migrations = allMigrations;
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
    const [oldApproval] = await db.query(
      "INSERT INTO publication_approvals(account_id,site_id,artifact_id,artifact_digest,action,domain_ids,request_key,expires_at,state) VALUES ($1,$2,$3,'old','Publish',$4::jsonb,'old-approval',now()+interval '1 hour','Pending') RETURNING id",
      [account.id, site.id, artifact.id, JSON.stringify([domain.id])],
    );
    await db.query(
      "INSERT INTO approval_history(approval_id,previous_state,new_state,actor,source) VALUES ($1,NULL,'Pending',$2,'mcp')",
      [oldApproval.id, account.id],
    );
    await db.runMigrations({ transaction: "all" });
    assert.equal(
      (
        await db.query("SELECT state FROM publication_approvals WHERE id=$1", [
          oldApproval.id,
        ])
      )[0].state,
      "Pending",
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM approval_history WHERE approval_id=$1",
          [oldApproval.id],
        )
      )[0].n,
      1,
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
    assert.deepEqual(
      await applyPublication(db, auth, first.id, site.id, operation.id),
      { failure: "binding_changed" },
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
    process.env.STATIC_PLATFORM_PREVIEW = "true";
    process.env.PLATFORM_BASE_DOMAIN = "example.test";
    const [a, b] = await Promise.all([
      applyPublication(db, auth, second.id, site.id, operation.id),
      applyPublication(db, auth, second.id, site.id, operation.id),
    ]);
    delete process.env.STATIC_PLATFORM_PREVIEW;
    assert.deepEqual(a, b);
    assert.equal(
      (
        await db.query(
          "SELECT bool_and(static_platform) AS enabled FROM publications WHERE site_id=$1",
          [site.id],
        )
      )[0].enabled,
      true,
    );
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
    await db.query(
      "UPDATE publications SET static_platform=false WHERE domain_id=$1",
      [domain.id],
    );
    process.env.STATIC_PLATFORM_PREVIEW = "true";
    // Retained rollback and per-host offline are serialized with publication.
    const publishedB = await requestPublication(
      db,
      auth,
      site.id,
      operationB.id,
      "publish-b",
    );
    assert.equal(
      await decidePublication(db, sessionHash, publishedB.id, "Approved"),
      true,
    );
    const secondVersion = await applyPublication(
      db,
      auth,
      publishedB.id,
      site.id,
      operationB.id,
    );
    assert.notEqual(secondVersion.versionId, a.versionId);
    assert.deepEqual(
      (
        await db.query(
          "SELECT static_platform FROM publications WHERE site_id=$1 ORDER BY domain_id",
          [site.id],
        )
      ).map((row) => row.static_platform),
      [false, true],
    );
    const domains = await db.query(
      "SELECT domain_id::text FROM publications WHERE site_id=$1 ORDER BY publications.domain_id",
      [site.id],
    );
    const pendingRollback = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "rollback-stale",
      "Rollback",
      a.versionId,
    );
    assert.equal(
      await decidePublication(db, sessionHash, pendingRollback.id, "Approved"),
      true,
    );
    assert.equal(
      await offlinePublication(db, sessionHash, domains[1].domain_id),
      true,
    );
    assert.deepEqual(
      await applyPublication(
        db,
        auth,
        pendingRollback.id,
        site.id,
        operation.id,
        "Rollback",
        a.versionId,
      ),
      { failure: "binding_changed" },
    );
    assert.deepEqual(
      await applyPublication(
        db,
        auth,
        pendingRollback.id,
        site.id,
        operation.id,
        "Rollback",
        a.versionId,
      ),
      { failure: "binding_changed" },
    );
    assert.equal(
      (
        await db.query("SELECT current_version_id FROM sites WHERE id=$1", [
          site.id,
        ])
      )[0].current_version_id,
      secondVersion.versionId,
    );
    const [neverPublished] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'c.example.test','platform','Active') RETURNING id",
      [account.id, site.id],
    );
    const beforeNoops = (
      await db.query("SELECT count(*)::int n FROM publication_history")
    )[0].n;
    assert.equal(
      await offlinePublication(db, sessionHash, domains[1].domain_id),
      true,
    );
    assert.equal(
      await offlinePublication(db, sessionHash, neverPublished.id),
      true,
    );
    assert.equal(
      (await db.query("SELECT count(*)::int n FROM publication_history"))[0].n,
      beforeNoops,
    );
    const rollback = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "rollback",
      "Rollback",
      a.versionId,
    );
    assert.equal(
      await decidePublication(db, sessionHash, rollback.id, "Approved"),
      true,
    );
    assert.deepEqual(
      await applyPublication(
        db,
        auth,
        rollback.id,
        site.id,
        operation.id,
        "Rollback",
        a.versionId,
      ),
      { versionId: a.versionId },
    );
    assert.deepEqual(
      (
        await db.query(
          "SELECT static_platform FROM publications WHERE site_id=$1 ORDER BY domain_id",
          [site.id],
        )
      ).map((row) => row.static_platform),
      [false, true],
    );
    delete process.env.STATIC_PLATFORM_PREVIEW;
    assert.equal(
      (
        await db.query("SELECT state FROM publications WHERE domain_id=$1", [
          domains[1].domain_id,
        ])
      )[0].state,
      "Offline",
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM site_versions WHERE site_id=$1",
          [site.id],
        )
      )[0].n,
      2,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM publication_failures WHERE account_id=$1 AND site_id=$2",
          [account.id, site.id],
        )
      )[0].n,
      2,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM publications WHERE domain_id=$1",
          [neverPublished.id],
        )
      )[0].n,
      0,
    );
    const transient = await requestPublication(
      db,
      auth,
      site.id,
      operationB.id,
      "transient",
      "Rollback",
      secondVersion.versionId,
    );
    assert.equal(
      await decidePublication(db, sessionHash, transient.id, "Approved"),
      true,
    );
    const observer = db.createQueryRunner();
    await observer.connect();
    const snapshot = async () => ({
      site: await observer.query(
        "SELECT current_version_id FROM sites WHERE id=$1",
        [site.id],
      ),
      versions: await observer.query(
        "SELECT id,artifact_id FROM site_versions WHERE site_id=$1 ORDER BY id",
        [site.id],
      ),
      publications: await observer.query(
        "SELECT domain_id,state FROM publications WHERE site_id=$1 ORDER BY domain_id",
        [site.id],
      ),
      history: await observer.query(
        "SELECT * FROM publication_history ORDER BY id",
      ),
      approval: await observer.query(
        "SELECT state,version_id FROM publication_approvals WHERE id=$1",
        [transient.id],
      ),
      failures: await observer.query(
        "SELECT * FROM publication_failures WHERE approval_id=$1",
        [transient.id],
      ),
    });
    const beforeTransient = await snapshot();
    await db.query(
      "CREATE FUNCTION fixture_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture transient fault'; END $$",
    );
    await db.query(
      "CREATE TRIGGER fixture_fault BEFORE INSERT ON publication_history FOR EACH ROW EXECUTE FUNCTION fixture_fault()",
    );
    await assert.rejects(
      () =>
        applyPublication(
          db,
          auth,
          transient.id,
          site.id,
          operationB.id,
          "Rollback",
          secondVersion.versionId,
        ),
      /fixture transient fault/,
    );
    assert.deepEqual(await snapshot(), beforeTransient);
    await db.query("DROP TRIGGER fixture_fault ON publication_history");
    await db.query("DROP FUNCTION fixture_fault()");
    assert.ok(
      (
        await applyPublication(
          db,
          auth,
          transient.id,
          site.id,
          operationB.id,
          "Rollback",
          secondVersion.versionId,
        )
      ).versionId,
    );
    await observer.release();
    // Restore the first retained version for the following fixture.
    const restore = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "restore-after-transient",
      "Rollback",
      a.versionId,
    );
    assert.equal(
      await decidePublication(db, sessionHash, restore.id, "Approved"),
      true,
    );
    assert.deepEqual(
      await applyPublication(
        db,
        auth,
        restore.id,
        site.id,
        operation.id,
        "Rollback",
        a.versionId,
      ),
      { versionId: a.versionId },
    );
    // The trigger delays after provisional site and history writes so the original
    // approval expires before the final guarded write; it is fixture-only.
    const expiring = await requestPublication(
      db,
      auth,
      site.id,
      operationB.id,
      "expire-during-write",
    );
    assert.equal(
      await decidePublication(db, sessionHash, expiring.id, "Approved"),
      true,
    );
    await db.query(
      "UPDATE publication_approvals SET expires_at=clock_timestamp()+interval '1 second' WHERE id=$1",
      [expiring.id],
    );
    await db.query(
      "CREATE FUNCTION fixture_delay() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(1.5); RETURN NEW; END $$",
    );
    await db.query(
      "CREATE TRIGGER fixture_delay BEFORE INSERT ON publication_history FOR EACH ROW EXECUTE FUNCTION fixture_delay()",
    );
    assert.deepEqual(
      await applyPublication(db, auth, expiring.id, site.id, operationB.id),
      { failure: "approval_expired" },
    );
    await db.query("DROP TRIGGER fixture_delay ON publication_history");
    await db.query("DROP FUNCTION fixture_delay()");
    assert.equal(
      (
        await db.query("SELECT current_version_id FROM sites WHERE id=$1", [
          site.id,
        ])
      )[0].current_version_id,
      a.versionId,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM publication_history WHERE approval_id=$1",
          [expiring.id],
        )
      )[0].n,
      0,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM site_versions WHERE site_id=$1",
          [site.id],
        )
      )[0].n,
      2,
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
      process.env.LIVE_PORT = "28570";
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
        "{\n admin off\n}\na.example.test:443 {\n tls /fixture/cert.pem /fixture/key.pem\n reverse_proxy host.docker.internal:28570\n}\n",
      );
      execFileSync(
        "docker",
        [
          "run",
          "-d",
          "--name",
          caddyName,
          "-p",
          "127.0.0.1:28569:443",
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
      const direct = await new Promise((resolve, reject) => {
        require("node:http")
          .get(
            {
              host: "127.0.0.1",
              port: 28570,
              path: "/",
              headers: { host: "a.example.test" },
            },
            (res) => {
              let body = "";
              res.on("data", (chunk) => (body += chunk));
              res.on("end", () => resolve(body));
            },
          )
          .on("error", reject);
      });
      assert.equal(direct, "hello");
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
              "a.example.test:28569:127.0.0.1",
              "https://a.example.test:28569/",
            ],
            { timeout: 2000 },
            (error, stdout) => (error ? reject(error) : resolve(stdout)),
          );
        });
      let output, lastError;
      for (let attempt = 0; attempt < 40; attempt++) {
        try {
          output = await curl();
          break;
        } catch (error) {
          lastError = error;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      if (!output) {
        console.error(lastError);
        console.error(
          require("node:child_process").spawnSync(
            "docker",
            ["logs", caddyName],
            { encoding: "utf8" },
          ).stderr,
        );
      }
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
    // Queue both transitions behind the account lock in each order.
    async function race(first, second) {
      const gate = db.createQueryRunner();
      await gate.connect();
      await gate.startTransaction();
      try {
        await gate.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [
          account.id,
        ]);
        const one = first();
        await new Promise((resolve) => setTimeout(resolve, 100));
        const two = second();
        await new Promise((resolve) => setTimeout(resolve, 100));
        await gate.commitTransaction();
        return await Promise.all([one, two]);
      } finally {
        if (gate.isTransactionActive) await gate.rollbackTransaction();
        await gate.release();
      }
    }
    const beforeOffline = await requestPublication(
      db,
      auth,
      site.id,
      operationB.id,
      "race-apply-first",
    );
    assert.equal(
      await decidePublication(db, sessionHash, beforeOffline.id, "Approved"),
      true,
    );
    const [appliedFirst, offlineSecond] = await race(
      () =>
        applyPublication(db, auth, beforeOffline.id, site.id, operationB.id),
      () => offlinePublication(db, sessionHash, domains[0].domain_id),
    );
    assert.ok(appliedFirst.versionId);
    assert.equal(offlineSecond, true);
    await db.query(
      "UPDATE publications SET state='Online' WHERE domain_id=$1",
      [domains[0].domain_id],
    );
    const afterOffline = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "race-offline-first",
      "Rollback",
      a.versionId,
    );
    assert.equal(
      await decidePublication(db, sessionHash, afterOffline.id, "Approved"),
      true,
    );
    const [offlineFirst, appliedSecond] = await race(
      () => offlinePublication(db, sessionHash, domains[0].domain_id),
      () =>
        applyPublication(
          db,
          auth,
          afterOffline.id,
          site.id,
          operation.id,
          "Rollback",
          a.versionId,
        ),
    );
    assert.equal(offlineFirst, true);
    assert.deepEqual(appliedSecond, { failure: "binding_changed" });
    assert.equal(
      (
        await db.query("SELECT current_version_id FROM sites WHERE id=$1", [
          site.id,
        ])
      )[0].current_version_id,
      appliedFirst.versionId,
    );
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
