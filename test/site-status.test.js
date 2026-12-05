const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const { siteStatus } = require("../build/site-status");

test("owned snapshot keeps failed scans, numeric history and per-host eligibility", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-status-"));
  process.env.DATABASE_URL = "postgres://localhost:25579/postgres";
  let db,
    app,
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
        "-p 25579 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    started = true;
    db = database();
    await db.initialize();
    await db.runMigrations({ transaction: "all" });
    const [a] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('status@example.test','x','127.0.0.1',now()) RETURNING id",
    );
    const [b] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('other@example.test','x','127.0.0.1',now()) RETURNING id",
    );
    const [s] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
      [a.id],
    );
    const [u] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'u','x','Accepted') RETURNING id",
      [a.id, s.id],
    );
    const [o] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
      [u.id],
    );
    const [art] = await db.query(
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','[]') RETURNING id",
      [o.id],
    );
    const [v] = await db.query(
      "INSERT INTO site_versions(site_id,artifact_id) VALUES ($1,$2) RETURNING id",
      [s.id, art.id],
    );
    await db.query("UPDATE sites SET current_version_id=$1 WHERE id=$2", [
      v.id,
      s.id,
    ]);
    const [d] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'status.example.test','platform','Active') RETURNING id",
      [a.id, s.id],
    );
    await db.query(
      "INSERT INTO publications(domain_id,site_id,state) VALUES ($1,$2,'Online')",
      [d.id, s.id],
    );
    const [u2] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'u2','x','Accepted') RETURNING id",
      [a.id, s.id],
    );
    const [o2] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Failed') RETURNING id",
      [u2.id],
    );
    await db.query(
      "INSERT INTO operation_history(operation_id,previous_state,new_state,actor,source,occurred_at) VALUES ($1,NULL,'Pending','worker','worker','2026-01-01'),($1,'Pending','Failed','worker','worker','2026-01-01')",
      [o2.id],
    );
    const status = await siteStatus(db, a.id, s.id);
    assert.equal(status.hosts[0].live, true);
    assert.equal(status.operations[0].state, "Failed");
    assert.equal(status.site.current_version_id, v.id);
    const scans = status.history.filter((h) => h.kind === "scan");
    assert.equal(scans[0].outcome, "Failed");
    assert.ok(BigInt(scans[0].id) > BigInt(scans[1].id));
    assert.equal(await siteStatus(db, b.id, s.id), undefined);
    assert.equal(await siteStatus(db, a.id, "999999"), undefined);
    const raw = "a".repeat(64);
    const hash = createHash("sha256").update(raw).digest("hex");
    await db.query(
      "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
      [hash, a.id],
    );
    const env = {
      ...process.env,
      PUBLIC_ORIGIN: "http://localhost:25480",
      TRUSTED_PROXY_IP: "127.0.0.1",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "25",
      SMTP_FROM: "test@example.test",
      PORT: "25480",
      PLATFORM_BASE_DOMAIN: "sites.example.com",
      TLS_PERMISSION_HOST: "127.0.0.1",
      TLS_PERMISSION_PORT: "25482",
      PREVIEW_BASE_DOMAIN: "previews.example.org",
      PREVIEW_LISTEN_HOST: "127.0.0.1",
      PREVIEW_PORT: "25481",
      CONTENT_ROOT: dir,
      SERVICE_HOST: "app.example.net",
    };
    for (const name of ["TERMS", "RULES", "DISCLAIMERS"]) {
      env[`POLICY_${name}_VERSION`] = "v1";
      env[`POLICY_${name}_TEXT`] = "text";
    }
    app = spawn("node", ["build/main.js"], { env, stdio: "ignore" });
    let response;
    for (let i = 0; i < 100; i++) {
      try {
        response = await fetch("http://127.0.0.1:25480/health");
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    assert.ok(response?.ok);
    const get = (path) =>
      fetch(`http://127.0.0.1:25480${path}`, {
        headers: { cookie: `__Host-session=${raw}` },
      });
    const page = await get(`/sites/${s.id}`);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /Open live site/);
    assert.match(html, /Create preview/);
    assert.match(html, /Failed/);
    assert.match(
      await (await get("/dashboard")).text(),
      new RegExp(`/sites/${s.id}`),
    );
    const absent = await get("/sites/999999");
    assert.equal(absent.status, 404);
    await db.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [a.id]);
    const inactive = await (await get(`/sites/${s.id}`)).text();
    assert.doesNotMatch(inactive, /Create preview/);
    assert.match(inactive, /Open live site/);
    await db.query("UPDATE domains SET state='Inactive' WHERE id=$1", [d.id]);
    assert.equal((await siteStatus(db, a.id, s.id)).hosts[0].live, false);
  } finally {
    if (app && app.exitCode === null) {
      app.kill();
      await new Promise((resolve) => app.once("exit", resolve));
    }
    if (db?.isInitialized) await db.destroy();
    if (started)
      execFileSync("pg_ctl", ["-D", dir, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    rmSync(dir, { recursive: true, force: true });
  }
});
