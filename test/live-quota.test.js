const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const { changeAllowance } = require("../build/administration");
const { SettingsCache } = require("../build/settings-cache");
const { allocateSubdomain } = require("../build/subdomains");

test("quota audit, transactional enforcement and reconnect", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-f013-"));
  const old = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://localhost:25483/postgres";
  process.env.PLATFORM_BASE_DOMAIN = "example.test";
  let db, one, two;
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
        "-p 25483 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    const migrations = db.migrations;
    db.migrations = migrations.filter(
      (m) => !m.constructor.name.endsWith("1700000000016"),
    );
    await db.runMigrations();
    await db.query(
      "UPDATE product_settings SET integer_value=7 WHERE key='platform_subdomain_allowance'",
    );
    db.migrations = migrations;
    await db.runMigrations();
    assert.equal(
      (await db.query("SELECT integer_value FROM product_settings"))[0]
        .integer_value,
      7,
    );
    const admin = (
      await db.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at,role) VALUES ('admin@example.test','x','192.0.2.1',now(),'super_admin') RETURNING id",
      )
    )[0].id;
    const owner = (
      await db.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('owner@example.test','x','192.0.2.2',now()) RETURNING id",
      )
    )[0].id;
    await db.query(
      "INSERT INTO sessions VALUES ('admin',$1,now()+interval '1 hour'),('owner',$2,now()+interval '1 hour')",
      [admin, owner],
    );
    one = new SettingsCache(db);
    two = new SettingsCache(db);
    await one.start();
    await two.start();
    assert.equal(one.value, 7);
    assert.equal(two.value, 7);
    await assert.rejects(changeAllowance(db, "owner", 1));
    await db.query(
      `CREATE FUNCTION deny_quota_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced audit failure'; END $$`,
    );
    await db.query(
      "CREATE TRIGGER deny_quota_audit BEFORE INSERT ON product_setting_history FOR EACH ROW EXECUTE FUNCTION deny_quota_audit()",
    );
    await assert.rejects(changeAllowance(db, "admin", 1));
    assert.equal(
      (await db.query("SELECT integer_value FROM product_settings"))[0]
        .integer_value,
      7,
    );
    assert.equal(
      (
        await db.query("SELECT count(*)::int AS n FROM product_setting_history")
      )[0].n,
      0,
    );
    await db.query("DROP TRIGGER deny_quota_audit ON product_setting_history");
    await changeAllowance(db, "admin", 1);
    await changeAllowance(db, "admin", 1);
    const history = await db.query(
      "SELECT previous_value,new_value,actor_account_id,source FROM product_setting_history",
    );
    assert.deepEqual(
      history.map((h) => [
        h.previous_value,
        h.new_value,
        h.actor_account_id,
        h.source,
      ]),
      [[7, 1, admin, "super_admin"]],
    );
    for (let i = 0; i < 100 && two.value !== 1; i++)
      await new Promise((r) => setTimeout(r, 20));
    assert.equal(two.value, 1);
    const web = { kind: "dashboard", sessionHash: "owner" };
    await allocateSubdomain(db, web, "first");
    await changeAllowance(db, "admin", 0);
    await assert.rejects(allocateSubdomain(db, web, "second"));
    assert.equal(
      (await db.query("SELECT count(*)::int AS n FROM domains"))[0].n,
      1,
    );
    await db.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND query='LISTEN product_settings_changed'",
    );
    for (let i = 0; i < 100 && two.value !== null; i++)
      await new Promise((r) => setTimeout(r, 20));
    assert.equal(two.value, null);
    await changeAllowance(db, "admin", 3);
    for (let i = 0; i < 150 && two.value !== 3; i++)
      await new Promise((r) => setTimeout(r, 20));
    assert.equal(two.value, 3);
  } finally {
    await one?.close();
    await two?.close();
    await db?.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "stop", "-m", "immediate"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
  }
});
