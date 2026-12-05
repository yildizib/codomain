const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const {
  allocateSubdomain,
  checkSubdomainAvailability,
  suggestSubdomain,
} = require("../build/subdomains");

test("transactional shared subdomain allocation, authorization and history", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-f003-pg-"));
  const oldUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://localhost:25449/postgres";
  process.env.PLATFORM_BASE_DOMAIN = "Example.Test";
  process.env.PLATFORM_RESERVED_LABELS = "reserved";
  process.env.SERVICE_HOST = "App.Example.Test";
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
        "-p 25449 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    await db.runMigrations({ transaction: "all" });
    const account = async (email) =>
      (
        await db.query(
          "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ($1,'hash','192.0.2.1',now()) RETURNING id",
          [email],
        )
      )[0].id;
    const a = await account("a@example.test");
    const b = await account("b@example.test");
    await db.query(
      "INSERT INTO sessions VALUES ('session-a',$1,now()+interval '1 hour'),('session-b',$2,now()+interval '1 hour')",
      [a, b],
    );
    const cred = (
      await db.query(
        "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,'token-a','Active') RETURNING id",
        [a],
      )
    )[0].id;
    const web = { kind: "dashboard", sessionHash: "session-a" },
      other = { kind: "dashboard", sessionHash: "session-b" },
      mcp = { kind: "mcp", credentialId: cred, tokenHash: "token-a" };
    const gate = db.createQueryRunner();
    await gate.connect();
    await db.query(
      "UPDATE sessions SET expires_at=clock_timestamp()+interval '300 milliseconds' WHERE token_hash='session-b'",
    );
    await gate.startTransaction();
    await gate.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [b]);
    const beforeDenied = (
      await db.query(
        "SELECT (SELECT count(*) FROM domains) AS domains,(SELECT count(*) FROM domain_history) AS history",
      )
    )[0];
    const pending = allocateSubdomain(db, other, "expired-while-locked");
    await new Promise((resolve) => setTimeout(resolve, 500));
    await gate.commitTransaction();
    await gate.release();
    await assert.rejects(
      () => pending,
      (e) => e.code === "forbidden",
    );
    const afterDenied = (
      await db.query(
        "SELECT (SELECT count(*) FROM domains) AS domains,(SELECT count(*) FROM domain_history) AS history",
      )
    )[0];
    assert.deepEqual(afterDenied, beforeDenied);
    await db.query(
      "UPDATE sessions SET expires_at=clock_timestamp()+interval '1 hour' WHERE token_hash='session-b'",
    );
    const fresh = await allocateSubdomain(db, other, "fresh-after-expiry");
    assert.equal(fresh.hostname, "fresh-after-expiry.example.test");
    assert.equal(
      (await checkSubdomainAvailability(db, web, "Choice")).hostname,
      "choice.example.test",
    );
    for (const bad of ["-bad", "bad-", "a.b", "a b", ""])
      await assert.rejects(
        () => allocateSubdomain(db, web, bad),
        (e) => e.code === "invalid",
      );
    await assert.rejects(
      () => allocateSubdomain(db, web, "reserved"),
      (e) => e.code === "reserved",
    );
    await assert.rejects(
      () => allocateSubdomain(db, web, "app"),
      (e) => e.code === "reserved",
    );
    await assert.rejects(
      () => allocateSubdomain(db, web, "www"),
      (e) => e.code === "reserved",
    );
    const suggestion = await suggestSubdomain(db, web);
    assert.equal(
      (await checkSubdomainAvailability(db, web, suggestion.label)).available,
      true,
    );
    for (let i = 0; i < 4; i++) await allocateSubdomain(db, web, `one-${i}`);
    const contenders = await Promise.allSettled([
      allocateSubdomain(db, web, "slot-web"),
      allocateSubdomain(db, mcp, "slot-mcp"),
    ]);
    assert.equal(contenders.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(
      contenders.find((x) => x.status === "rejected").reason.code,
      "quota",
    );
    assert.equal(
      Number(
        (
          await db.query("SELECT count(*) FROM domains WHERE account_id=$1", [
            a,
          ])
        )[0].count,
      ),
      5,
    );
    await db.query(
      "UPDATE product_settings SET integer_value=10 WHERE key='platform_subdomain_allowance'",
    );
    const sitesBeforeRace = Number(
      (await db.query("SELECT count(*) FROM sites"))[0].count,
    );
    const same = await Promise.allSettled([
      allocateSubdomain(db, web, "SAME"),
      allocateSubdomain(db, other, "same"),
    ]);
    assert.equal(same.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(
      same.find((x) => x.status === "rejected").reason.code,
      "unavailable",
    );
    assert.equal(
      Number(
        (
          await db.query(
            "SELECT count(*) FROM domains WHERE hostname='same.example.test'",
          )
        )[0].count,
      ),
      1,
    );
    assert.equal(
      Number((await db.query("SELECT count(*) FROM sites"))[0].count),
      sitesBeforeRace + 1,
    );
    const ownerSite = (
      await db.query("SELECT id FROM sites WHERE account_id=$1 LIMIT 1", [a])
    )[0].id;
    const existingSiteDomain = await allocateSubdomain(
      db,
      web,
      "same-site",
      ownerSite,
    );
    assert.equal(existingSiteDomain.siteId, ownerSite);
    await assert.rejects(
      () => allocateSubdomain(db, other, "foreign", ownerSite),
      (e) => e.code === "site_not_found",
    );
    const before = Number(
      (await db.query("SELECT count(*) FROM sites"))[0].count,
    );
    await db.query(
      `CREATE FUNCTION reject_domain_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$`,
    );
    await db.query(
      "CREATE TRIGGER reject_history BEFORE INSERT ON domain_history FOR EACH ROW EXECUTE FUNCTION reject_domain_history()",
    );
    await assert.rejects(() => allocateSubdomain(db, web, "rollback"));
    assert.equal(
      Number((await db.query("SELECT count(*) FROM sites"))[0].count),
      before,
    );
    assert.equal(
      Number(
        (
          await db.query(
            "SELECT count(*) FROM domains WHERE hostname='rollback.example.test'",
          )
        )[0].count,
      ),
      0,
    );
    await db.query("DROP TRIGGER reject_history ON domain_history");
    await db.query("UPDATE mcp_credentials SET state='Revoked' WHERE id=$1", [
      cred,
    ]);
    await assert.rejects(
      () => allocateSubdomain(db, mcp, "revoked"),
      (e) => e.code === "forbidden",
    );
    await db.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [a]);
    await assert.rejects(
      () => allocateSubdomain(db, web, "inactive"),
      (e) => e.code === "forbidden",
    );
    const rows = await db.query(
      "SELECT d.hostname,d.account_id,s.account_id AS site_account,d.state,h.previous_state,h.new_state,h.source FROM domains d JOIN sites s ON s.id=d.site_id JOIN domain_history h ON h.domain_id=d.id",
    );
    assert.ok(
      rows.every(
        (r) =>
          r.account_id === r.site_account &&
          r.state === "Active" &&
          r.previous_state === null &&
          r.new_state === "Active" &&
          ["dashboard", "mcp"].includes(r.source),
      ),
    );
  } finally {
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "stop", "-m", "immediate"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
    if (oldUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = oldUrl;
  }
});
