const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = require("node:fs");
const http = require("node:http");
const { startLiveServer } = require("../build/live");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const net = require("node:net");
const { database } = require("../build/database");
const {
  requestPublication,
  decidePublication,
  applyPublication,
  offlinePublication,
} = require("../build/publication");
const { siteStatus } = require("../build/site-status");

test("ready custom host joins only a fresh publish and remains offline after removal", async () => {
  const socket = net.createServer();
  await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const dir = mkdtempSync(join(tmpdir(), "linked-publication-"));
  let db,
    live,
    started = false;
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
        `-p ${port} -h 127.0.0.1`,
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    started = true;
    process.env.DATABASE_URL = `postgres://localhost:${port}/postgres`;
    db = database();
    await db.initialize();
    await db.runMigrations({ transaction: "all" });
    await db.query(
      `CREATE TABLE IF NOT EXISTS custom_certificates (domain_id BIGINT PRIMARY KEY REFERENCES domains(id), source TEXT NOT NULL, storage_key UUID NOT NULL, fingerprint TEXT NOT NULL, not_before TIMESTAMPTZ NOT NULL, not_after TIMESTAMPTZ NOT NULL, state TEXT NOT NULL)`,
    );
    const [a] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('linked@example.test','x','127.0.0.1',now()) RETURNING id",
    );
    const [s] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
      [a.id],
    );
    const [c] = await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
      [a.id, "a".repeat(64)],
    );
    const auth = { credentialId: c.id, tokenHash: "a".repeat(64) };
    await db.query(
      "INSERT INTO sessions(account_id,token_hash,expires_at) VALUES ($1,'session',now()+interval '1 hour')",
      [a.id],
    );
    const [platform] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'a.example.test','platform','Active') RETURNING id",
      [a.id, s.id],
    );
    const [custom] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'b.example.test','custom_domain','Pending') RETURNING id",
      [a.id, s.id],
    );
    const [u] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'u','x','Accepted') RETURNING id",
      [a.id, s.id],
    );
    const [o] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
      [u.id],
    );
    await db.query(
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','[]')",
      [o.id],
    );
    const key = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    mkdirSync(join(dir, key));
    writeFileSync(join(dir, key, "1"), "hello");
    await db.query(
      "UPDATE sealed_artifacts SET manifest=$1::jsonb WHERE operation_id=$2",
      [JSON.stringify([{ path: "index.html", fileId: "1", size: 5 }]), o.id],
    );
    process.env.CONTENT_ROOT = dir;
    process.env.LIVE_LISTEN_HOST = "127.0.0.1";
    process.env.LIVE_PORT = "0";
    live = startLiveServer(db);
    await new Promise((resolve) => live.once("listening", resolve));
    const getCustom = () =>
      new Promise((resolve, reject) =>
        http
          .get(
            {
              host: "127.0.0.1",
              port: live.address().port,
              headers: { host: "b.example.test" },
            },
            (res) => {
              res.resume();
              res.on("end", () => resolve(res.statusCode));
            },
          )
          .on("error", reject),
      );
    const approve = async (key) => {
      const p = await requestPublication(db, auth, s.id, o.id, key);
      assert.equal(
        await decidePublication(db, "session", p.id, "Approved"),
        true,
      );
      return p;
    };
    const initial = await approve("initial");
    const v1 = await applyPublication(db, auth, initial.id, s.id, o.id);
    const stale = await approve("stale");
    await db.query(
      "INSERT INTO custom_certificates(domain_id,source,storage_key,fingerprint,not_before,not_after,state) VALUES ($1,'customer','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',$2,now()-interval '1 day',now()+interval '1 day','Ready')",
      [custom.id, "a".repeat(64)],
    );
    assert.deepEqual(await applyPublication(db, auth, stale.id, s.id, o.id), {
      failure: "binding_changed",
    });
    assert.equal(
      (
        await db.query("SELECT current_version_id FROM sites WHERE id=$1", [
          s.id,
        ])
      )[0].current_version_id,
      v1.versionId,
    );
    assert.equal(
      (await db.query("SELECT state FROM domains WHERE id=$1", [custom.id]))[0]
        .state,
      "Pending",
    );
    const next = await approve("next");
    assert.deepEqual(
      (
        await db.query(
          "SELECT domain_ids FROM publication_approvals WHERE id=$1",
          [next.id],
        )
      )[0].domain_ids,
      [platform.id, custom.id],
    );
    await applyPublication(db, auth, next.id, s.id, o.id);
    const rollback = await requestPublication(
      db,
      auth,
      s.id,
      o.id,
      "rollback",
      "Rollback",
      v1.versionId,
    );
    assert.equal(
      await decidePublication(db, "session", rollback.id, "Approved"),
      true,
    );
    await applyPublication(
      db,
      auth,
      rollback.id,
      s.id,
      o.id,
      "Rollback",
      v1.versionId,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS count FROM publications WHERE site_id=$1 AND state='Online'",
          [s.id],
        )
      )[0].count,
      2,
    );
    assert.equal(
      (await db.query("SELECT state FROM domains WHERE id=$1", [custom.id]))[0]
        .state,
      "Active",
    );
    assert.equal(await getCustom(), 200);
    let status = await siteStatus(db, a.id, s.id);
    assert.equal(
      status.hosts.find((h) => h.id === custom.id).certificate_ready,
      true,
    );
    assert.equal(status.hosts.find((h) => h.id === custom.id).live, true);
    const pending = await approve("staged-binding");
    await db.query(
      "INSERT INTO certificate_install_operations(domain_id,previous_storage_key,storage_key,source,fingerprint,not_before,not_after,state) VALUES ($1,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','customer',$2,now()-interval '1 day',now()+interval '1 day','Staged')",
      [custom.id, "b".repeat(64)],
    );
    status = await siteStatus(db, a.id, s.id);
    assert.equal(
      status.hosts.find((h) => h.id === custom.id).certificate_ready,
      false,
    );
    assert.equal(status.hosts.find((h) => h.id === custom.id).live, false);
    assert.equal(await getCustom(), 404);
    assert.deepEqual(await applyPublication(db, auth, pending.id, s.id, o.id), {
      failure: "binding_changed",
    });
    await db.query(
      "DELETE FROM certificate_install_operations WHERE domain_id=$1",
      [custom.id],
    );
    assert.equal(await getCustom(), 200);
    await db.query(
      "UPDATE custom_certificates SET not_after=now()-interval '1 second' WHERE domain_id=$1",
      [custom.id],
    );
    assert.equal(
      (await siteStatus(db, a.id, s.id)).hosts.find((h) => h.id === custom.id)
        .live,
      false,
    );
    assert.equal(await getCustom(), 404);
    await db.query(
      "UPDATE custom_certificates SET not_after=now()+interval '1 day' WHERE domain_id=$1",
      [custom.id],
    );
    assert.equal(await offlinePublication(db, "session", custom.id), true);
    const update = await approve("update");
    assert.deepEqual(
      (
        await db.query(
          "SELECT domain_ids FROM publication_approvals WHERE id=$1",
          [update.id],
        )
      )[0].domain_ids,
      [platform.id],
    );
    await applyPublication(db, auth, update.id, s.id, o.id);
    status = await siteStatus(db, a.id, s.id);
    assert.equal(status.hosts.find((h) => h.id === custom.id).live, false);
    await db.query(
      "UPDATE custom_certificates SET not_after=now()-interval '1 second' WHERE domain_id=$1",
      [custom.id],
    );
    assert.equal(
      (await siteStatus(db, a.id, s.id)).hosts.find((h) => h.id === custom.id)
        .certificate_ready,
      false,
    );
  } finally {
    if (live) await new Promise((resolve) => live.close(resolve));
    if (db?.isInitialized) await db.destroy();
    if (started)
      execFileSync("pg_ctl", ["-D", dir, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    rmSync(dir, { recursive: true, force: true });
  }
});
