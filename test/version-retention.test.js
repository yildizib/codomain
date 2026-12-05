const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = require("node:fs");
const http = require("node:http");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const { listVersions, removeVersion } = require("../build/version-retention");
const {
  requestPublication,
  applyPublication,
} = require("../build/publication");

test("retention migrates existing data, protects pins and preserves history", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-f009-"));
  process.env.DATABASE_URL = "postgres://localhost:28609/postgres";
  let db, live;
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
        "-p 28609 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    const all = db.migrations;
    db.migrations = all.filter(
      (m) => !m.constructor.name.startsWith("VersionRetention"),
    );
    await db.runMigrations();
    db.migrations = all;
    const [account] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('f009@example.test','x','127.0.0.1',now()) RETURNING id",
    );
    const [site] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'f009') RETURNING id",
      [account.id],
    );
    const [credential] = await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
      [account.id, "a".repeat(64)],
    );
    const auth = { credentialId: credential.id, tokenHash: "a".repeat(64) };
    await db.query(
      "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ('session',$1,now()+interval '1 day')",
      [account.id],
    );
    const hosts = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'f009-a.example.test','platform','Active'),($1,$2,'f009-b.example.test','platform','Active') RETURNING id",
      [account.id, site.id],
    );
    const [upload] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'upload','x','Accepted') RETURNING id",
      [account.id, site.id],
    );
    const [operation] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
      [upload.id],
    );
    const [artifact] = await db.query(
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'f009', '[]') RETURNING id",
      [operation.id],
    );
    const versions = await db.query(
      "INSERT INTO site_versions(site_id,artifact_id,created_at) SELECT $1,$2,now()+n*interval '1 second' FROM generate_series(1,51) n RETURNING id",
      [site.id, artifact.id],
    );
    await db.query("UPDATE sites SET current_version_id=$1 WHERE id=$2", [
      versions[0].id,
      site.id,
    ]);
    await db.runMigrations();
    for (const [source, reason] of [
      [null, "manual"],
      ["mcp", null],
    ]) {
      await assert.rejects(
        db.query(
          "UPDATE site_versions SET removed_at=clock_timestamp(),removal_actor='actor',removal_source=$1,removal_reason=$2 WHERE id=$3",
          [source, reason, versions[5].id],
        ),
        { code: "23514" },
      );
    }
    assert.equal((await listVersions(db, auth, site.id)).length, 51);
    assert.equal(
      (await listVersions(db, auth, site.id))[0].operation_id,
      operation.id,
    );
    await assert.rejects(removeVersion(db, auth, site.id, versions[0].id), {
      code: "protected",
    });
    await db.query(
      "INSERT INTO publications(domain_id,site_id,state) SELECT id,$1,'Online' FROM domains WHERE site_id=$1",
      [site.id],
    );
    const approval = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "rollback",
      "Rollback",
      versions[1].id,
    );
    await assert.rejects(removeVersion(db, auth, site.id, versions[1].id), {
      code: "protected",
    });
    await db.query(
      "UPDATE publication_approvals SET state='Approved' WHERE id=$1",
      [approval.id],
    );
    const publish = await requestPublication(
      db,
      auth,
      site.id,
      operation.id,
      "publish-52",
    );
    await db.query(
      "UPDATE publication_approvals SET state='Approved' WHERE id=$1",
      [publish.id],
    );
    await applyPublication(db, auth, publish.id, site.id, operation.id);
    const retained = await listVersions(db, auth, site.id);
    assert.equal(retained.length, 51); // latest 50 plus the older rollback pin
    assert.ok(retained.some((v) => v.id === versions[1].id));
    assert.ok(!retained.some((v) => v.id === versions[0].id));
    async function race(target, rollbackFirst) {
      const gate = db.createQueryRunner();
      await gate.connect();
      await gate.startTransaction();
      await gate.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [
        account.id,
      ]);
      const rollback = () =>
        requestPublication(
          db,
          auth,
          site.id,
          operation.id,
          `race-${target}`,
          "Rollback",
          target,
        );
      const deletion = () => removeVersion(db, auth, site.id, target);
      const first = (rollbackFirst ? rollback : deletion)().then(
        (value) => ({ value }),
        (error) => ({ error }),
      );
      const waiters = async (count) => {
        for (let i = 0; i < 200; i++) {
          const [row] = await db.query(
            "SELECT count(*)::int n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM accounts WHERE id=%'",
          );
          if (row.n >= count) return;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        throw new Error("account lock waiters did not queue");
      };
      try {
        await waiters(1);
        const second = (rollbackFirst ? deletion : rollback)().then(
          (value) => ({ value }),
          (error) => ({ error }),
        );
        await waiters(2);
        await gate.commitTransaction();
        const [one, two] = await Promise.all([first, second]);
        assert.ok(one.value);
        assert.equal(two.error.code, rollbackFirst ? "protected" : "not_found");
        const [row] = await db.query(
          "SELECT removed_at FROM site_versions WHERE id=$1",
          [target],
        );
        assert.equal(row.removed_at !== null, !rollbackFirst);
      } finally {
        if (gate.isTransactionActive) await gate.rollbackTransaction();
        await gate.release();
      }
    }
    await race(versions[3].id, true);
    await race(versions[4].id, false);
    await removeVersion(
      db,
      { kind: "dashboard", sessionHash: "session" },
      site.id,
      versions[2].id,
    );
    const marker = (
      await db.query(
        "SELECT removed_at,removal_actor,removal_source,removal_reason FROM site_versions WHERE id=$1",
        [versions[2].id],
      )
    )[0];
    await removeVersion(db, auth, site.id, versions[2].id);
    assert.deepEqual(
      (
        await db.query(
          "SELECT removed_at,removal_actor,removal_source,removal_reason FROM site_versions WHERE id=$1",
          [versions[2].id],
        )
      )[0],
      marker,
    );
    await assert.rejects(
      requestPublication(
        db,
        auth,
        site.id,
        operation.id,
        "removed",
        "Rollback",
        versions[2].id,
      ),
      { code: "not_found" },
    );
    const result = await applyPublication(
      db,
      auth,
      approval.id,
      site.id,
      operation.id,
      "Rollback",
      versions[1].id,
    );
    assert.equal(result.versionId, versions[1].id);
    assert.deepEqual(
      await applyPublication(
        db,
        auth,
        approval.id,
        site.id,
        operation.id,
        "Rollback",
        versions[1].id,
      ),
      result,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM publications WHERE site_id=$1 AND state='Online'",
          [site.id],
        )
      )[0].n,
      2,
    );
    assert.equal(hosts.length, 2);
    // Each scenario gets a distinct site so its ordering and retained counts are explicit.
    async function fixture(label, count = 50) {
      const [s] = await db.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,$2) RETURNING id",
        [account.id, label],
      );
      await db.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,$3,'platform','Active')",
        [account.id, s.id, `${label}.example.test`],
      );
      const [u] = await db.query(
        "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,$3,'x','Accepted') RETURNING id",
        [account.id, s.id, `u-${label}`],
      );
      const [o] = await db.query(
        "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
        [u.id],
      );
      const [a] = await db.query(
        "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,$2,'[]') RETURNING id",
        [o.id, `artifact-${label}`],
      );
      const vs = await db.query(
        "INSERT INTO site_versions(site_id,artifact_id,created_at) SELECT $1,$2,clock_timestamp() - (100-n)*interval '1 second' FROM generate_series(1,$3) n RETURNING id",
        [s.id, a.id, count],
      );
      await db.query("UPDATE sites SET current_version_id=$1 WHERE id=$2", [
        vs[vs.length - 1].id,
        s.id,
      ]);
      await db.query(
        "INSERT INTO publications(domain_id,site_id,state) SELECT id,$1,'Online' FROM domains WHERE site_id=$1",
        [s.id],
      );
      return {
        site: s.id,
        op: o.id,
        artifact: a.id,
        versions: vs.map((v) => v.id),
      };
    }
    async function approved(f, key, action = "Publish", target) {
      const req = await requestPublication(
        db,
        auth,
        f.site,
        f.op,
        key,
        action,
        target,
      );
      await db.query(
        "UPDATE publication_approvals SET state='Approved' WHERE id=$1",
        [req.id],
      );
      return req;
    }
    async function pin(f, key, target) {
      return requestPublication(
        db,
        auth,
        f.site,
        f.op,
        key,
        "Rollback",
        target,
      );
    }
    const boundary = await fixture("boundary");
    const p51 = await approved(boundary, "boundary-publish");
    const made = await applyPublication(
      db,
      auth,
      p51.id,
      boundary.site,
      boundary.op,
    );
    const boundaryIds = (await listVersions(db, auth, boundary.site)).map(
      (v) => v.id,
    );
    assert.equal(boundaryIds.length, 50);
    assert.deepEqual(
      new Set(boundaryIds),
      new Set([...boundary.versions.slice(1), made.versionId]),
    );
    for (const state of ["Pending", "Approved"]) {
      const f = await fixture(`pin-${state.toLowerCase()}`);
      const hold = await pin(f, `hold-${state}`, f.versions[0]);
      if (state === "Approved")
        await db.query(
          "UPDATE publication_approvals SET state='Approved' WHERE id=$1",
          [hold.id],
        );
      const pub = await approved(f, `publish-${state}`);
      await applyPublication(db, auth, pub.id, f.site, f.op);
      const ids = (await listVersions(db, auth, f.site)).map((v) => v.id);
      assert.equal(ids.length, 51);
      assert.ok(ids.includes(f.versions[0]));
    }
    for (const state of ["expired", "denied", "failed"]) {
      const f = await fixture(`release-${state}`, 51);
      const hold = await pin(f, `release-${state}`, f.versions[0]);
      if (state === "expired")
        await db.query(
          "UPDATE publication_approvals SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
          [hold.id],
        );
      if (state === "denied")
        await db.query(
          "UPDATE publication_approvals SET state='Denied' WHERE id=$1",
          [hold.id],
        );
      if (state === "failed")
        await db.query(
          "INSERT INTO publication_failures(approval_id,account_id,site_id,reason) VALUES ($1,$2,$3,'binding_changed')",
          [hold.id, account.id, f.site],
        );
      assert.equal((await listVersions(db, auth, f.site)).length, 51); // release itself does not prune
      const pub = await approved(f, `release-publish-${state}`);
      await applyPublication(db, auth, pub.id, f.site, f.op);
      const ids = (await listVersions(db, auth, f.site)).map((v) => v.id);
      assert.equal(ids.length, 50);
      assert.ok(!ids.includes(f.versions[0]));
    }
    const rollbackPrune = await fixture("rollback-prune", 51);
    await db.query("UPDATE sites SET current_version_id=$1 WHERE id=$2", [
      rollbackPrune.versions[0],
      rollbackPrune.site,
    ]);
    const rb = await approved(
      rollbackPrune,
      "rollback-prune",
      "Rollback",
      rollbackPrune.versions[1],
    );
    await applyPublication(
      db,
      auth,
      rb.id,
      rollbackPrune.site,
      rollbackPrune.op,
      "Rollback",
      rollbackPrune.versions[1],
    );
    const afterRb = (await listVersions(db, auth, rollbackPrune.site)).map(
      (v) => v.id,
    );
    assert.equal(afterRb.length, 50);
    assert.ok(!afterRb.includes(rollbackPrune.versions[0]));
    assert.ok(afterRb.includes(rollbackPrune.versions[1]));
    const locked = await fixture("lock-expiry", 52);
    const expiry = await pin(locked, "lock-expiry", locked.versions[0]);
    await db.query(
      "UPDATE publication_approvals SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=$1",
      [expiry.id],
    );
    const gate = db.createQueryRunner();
    await gate.connect();
    await gate.startTransaction();
    await gate.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [
      account.id,
    ]);
    const queued = removeVersion(db, auth, locked.site, locked.versions[1]);
    try {
      for (let i = 0; i < 100; i++) {
        const [row] = await db.query(
          "SELECT count(*)::int n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM accounts WHERE id=%'",
        );
        if (row.n) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
        if (i === 99) throw new Error("writer did not wait");
      }
      assert.equal(
        (
          await db.query(
            "SELECT expires_at>clock_timestamp() AS valid FROM publication_approvals WHERE id=$1",
            [expiry.id],
          )
        )[0].valid,
        true,
      );
      while (
        (
          await db.query(
            "SELECT expires_at>clock_timestamp() AS valid FROM publication_approvals WHERE id=$1",
            [expiry.id],
          )
        )[0].valid
      )
        await db.query("SELECT pg_sleep(0.05)");
      await gate.commitTransaction();
      await queued;
    } finally {
      if (gate.isTransactionActive) await gate.rollbackTransaction();
      await gate.release();
    }
    assert.ok(
      !(await listVersions(db, auth, locked.site)).some(
        (v) => v.id === locked.versions[0],
      ),
    );
    const atomic = await fixture("atomic", 51);
    const key = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    mkdirSync(join(dir, key));
    writeFileSync(join(dir, key, "1"), "old bytes");
    await db.query(
      "UPDATE sealed_artifacts SET storage_key=$1,manifest=$2::jsonb WHERE id=$3",
      [
        key,
        JSON.stringify([{ path: "index.html", fileId: "1", size: 9 }]),
        atomic.artifact,
      ],
    );
    process.env.CONTENT_ROOT = dir;
    process.env.LIVE_LISTEN_HOST = "127.0.0.1";
    process.env.LIVE_PORT = "0";
    live = require("../build/live").startLiveServer(db);
    await new Promise((resolve) => live.once("listening", resolve));
    const liveBytes = () =>
      new Promise((resolve, reject) =>
        http
          .get(
            {
              host: "127.0.0.1",
              port: live.address().port,
              headers: { host: "atomic.example.test" },
            },
            (res) => {
              const parts = [];
              res.on("data", (x) => parts.push(x));
              res.on("end", () => resolve(Buffer.concat(parts).toString()));
            },
          )
          .on("error", reject),
      );
    assert.equal(await liveBytes(), "old bytes");
    const atomicPub = await approved(atomic, "atomic-publish");
    const observer = db.createQueryRunner();
    await observer.connect();
    const snapshot = async () => ({
      site: await observer.query(
        "SELECT current_version_id FROM sites WHERE id=$1",
        [atomic.site],
      ),
      versions: await observer.query(
        "SELECT id,site_id,artifact_id,created_at,removed_at,removal_actor,removal_source,removal_reason FROM site_versions WHERE site_id=$1 ORDER BY id",
        [atomic.site],
      ),
      publications: await observer.query(
        "SELECT p.domain_id,p.site_id,p.state FROM publications p WHERE p.site_id=$1 ORDER BY p.domain_id",
        [atomic.site],
      ),
      approval: await observer.query(
        "SELECT * FROM publication_approvals WHERE id=$1",
        [atomicPub.id],
      ),
      history: await observer.query(
        "SELECT h.* FROM publication_history h JOIN domains d ON d.id=h.domain_id WHERE d.site_id=$1 ORDER BY h.id",
        [atomic.site],
      ),
      approvalHistory: await observer.query(
        "SELECT h.* FROM approval_history h JOIN publication_approvals a ON a.id=h.approval_id WHERE a.site_id=$1 ORDER BY h.id",
        [atomic.site],
      ),
    });
    const before = await snapshot();
    await db.query(
      `CREATE FUNCTION f009_abort_prune() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.site_id = ${atomic.site} AND NEW.removal_reason='automatic' THEN RAISE EXCEPTION 'test abort'; END IF; RETURN NEW; END $$`,
    );
    await db.query(
      "CREATE TRIGGER f009_abort_prune AFTER UPDATE ON site_versions FOR EACH ROW EXECUTE FUNCTION f009_abort_prune()",
    );
    await assert.rejects(
      applyPublication(db, auth, atomicPub.id, atomic.site, atomic.op),
      /test abort/,
    );
    assert.equal(await liveBytes(), "old bytes");
    assert.deepEqual(await snapshot(), before);
    await observer.release();
    await db.query("DROP TRIGGER f009_abort_prune ON site_versions");
    await db.query("DROP FUNCTION f009_abort_prune()");
    await applyPublication(db, auth, atomicPub.id, atomic.site, atomic.op);
    assert.equal((await listVersions(db, auth, atomic.site)).length, 50);
    const manual = await fixture("atomic-manual", 52);
    const manualTarget = manual.versions[10];
    await db.query(
      `CREATE FUNCTION f009_abort_manual_prune() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.site_id = ${manual.site} AND NEW.removal_reason='automatic' THEN RAISE EXCEPTION 'test manual abort'; END IF; RETURN NEW; END $$`,
    );
    await db.query(
      "CREATE TRIGGER f009_abort_manual_prune AFTER UPDATE ON site_versions FOR EACH ROW EXECUTE FUNCTION f009_abort_manual_prune()",
    );
    await assert.rejects(
      removeVersion(db, auth, manual.site, manualTarget),
      /test manual abort/,
    );
    const manualRows = await db.query(
      "SELECT id,removed_at FROM site_versions WHERE site_id=$1 ORDER BY id",
      [manual.site],
    );
    assert.equal(manualRows.length, 52);
    assert.ok(manualRows.every((v) => v.removed_at === null));
    await db.query("DROP TRIGGER f009_abort_manual_prune ON site_versions");
    await db.query("DROP FUNCTION f009_abort_manual_prune()");
    await removeVersion(db, auth, manual.site, manualTarget);
    const manualAfter = await db.query(
      "SELECT id,removal_reason FROM site_versions WHERE site_id=$1 AND removed_at IS NOT NULL ORDER BY id",
      [manual.site],
    );
    assert.deepEqual(
      manualAfter.map((v) => [v.id, v.removal_reason]),
      [
        [manual.versions[0], "automatic"],
        [manualTarget, "manual"],
      ],
    );
    await db.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [
      account.id,
    ]);
    await assert.rejects(listVersions(db, auth, site.id), {
      code: "forbidden",
    });
    await assert.rejects(
      removeVersion(
        db,
        { kind: "dashboard", sessionHash: "session" },
        site.id,
        versions[3].id,
      ),
      { code: "forbidden" },
    );
  } finally {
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
