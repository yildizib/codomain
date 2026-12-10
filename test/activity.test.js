const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { execFileSync } = require("node:child_process");
const { database } = require("../build/database");
const { activityPage } = require("../build/activity");

test("activity pages preserve precision and account isolation", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-f011-"));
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
        "-p 26477 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    process.env.DATABASE_URL = "postgres://localhost:26477/postgres";
    db = database();
    await db.initialize();
    const migrations = db.migrations;
    db.migrations = migrations.filter(
      (m) =>
        !m.constructor.name.startsWith("CustomerActivity") &&
        !m.constructor.name.startsWith("DomainChangeActivity"),
    );
    await db.runMigrations();
    const [a, b] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('a@example.test','hash','127.0.0.1',now()),('b@example.test','hash','127.0.0.1',now()) RETURNING id",
    );
    const [c] = await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,'hash','Active') RETURNING id",
      [a.id],
    );
    const [foreign] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'foreign') RETURNING id",
      [b.id],
    );
    await db.query(
      "INSERT INTO mcp_activity(account_id,credential_id,action,resource,outcome) VALUES ($1,$2,'site_read',$3,'denied')",
      [a.id, c.id, foreign.id],
    );
    await db.query(
      "INSERT INTO account_history(account_id,new_state,actor,source,occurred_at) SELECT $1,'Active','customer','dashboard','2026-01-01 00:00:00.123456+00'::timestamptz FROM generate_series(1,55)",
      [a.id],
    );
    await db.query(
      "INSERT INTO account_history(account_id,new_state,actor,source) VALUES ($1,'Inactive','customer','dashboard')",
      [b.id],
    );
    db.migrations = migrations;
    await db.runMigrations();
    assert.equal(
      Number((await db.query("SELECT count(*) FROM mcp_activity"))[0].count),
      1,
    );
    const first = await activityPage(db, a.id);
    assert.equal(first.items.length, 50);
    assert.ok(first.next);
    const second = await activityPage(db, a.id, first.next);
    assert.equal(second.items.length, 6);
    assert.equal(
      new Set([...first.items, ...second.items].map((x) => `${x.kind}:${x.id}`))
        .size,
      56,
    );
    assert.equal(
      [...first.items, ...second.items].find((x) => x.kind === "legacy")
        .resource_id,
      null,
    );
    assert.equal((await activityPage(db, b.id)).items.length, 1);
    assert.equal((await activityPage(db, b.id, first.next)).items.length, 0);
    await assert.rejects(
      () =>
        db.transaction(async (m) => {
          await m.query(
            "INSERT INTO account_history(account_id,new_state,actor,source) VALUES ($1,'Inactive','customer','dashboard')",
            [a.id],
          );
          throw new Error("force rollback");
        }),
      /force rollback/,
    );
    assert.equal(
      (await activityPage(db, a.id)).items.some(
        (x) => x.outcome === "Inactive",
      ),
      false,
    );
    const [otherCredential] = await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,'other-hash','Active') RETURNING id",
      [b.id],
    );
    await db.query(
      "INSERT INTO mcp_activity(account_id,credential_id,action,resource,outcome) VALUES ($1,$2,'site_read',$3,'success')",
      [a.id, otherCredential.id, foreign.id],
    );
    await db.query(
      "INSERT INTO mcp_activity(account_id,credential_id,action,resource,outcome) VALUES ($1,$2,'site_read',$3,'success')",
      [a.id, c.id, foreign.id],
    );
    const untrusted = await activityPage(db, a.id);
    const legacy = untrusted.items.filter((x) => x.kind === "legacy");
    assert.equal(legacy.length, 2);
    assert.ok(legacy.every((x) => x.resource_id === null));
    await assert.rejects(() => activityPage(db, a.id, "%%%"), /Invalid cursor/);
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
