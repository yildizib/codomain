const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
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
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
