const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const net = require("node:net");
const http = require("node:http");

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const port = server.address().port;
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}
const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const { siteStatus } = require("../build/site-status");
const {
  requestPublication,
  applyPublication,
  decidePublication,
  offlinePublication,
} = require("../build/publication");
const { startLiveServer } = require("../build/live");

test("owned snapshot keeps failed scans, numeric history and per-host eligibility", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-status-"));
  const [pgPort, appPort, tlsPort, previewPort, livePort] = await Promise.all([
    freePort(),
    freePort(),
    freePort(),
    freePort(),
    freePort(),
  ]);
  process.env.DATABASE_URL = `postgres://localhost:${pgPort}/postgres`;
  let db,
    app,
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
        `-p ${pgPort} -h 127.0.0.1`,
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
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',$2::jsonb) RETURNING id",
      [
        o.id,
        JSON.stringify([
          { path: "index.html", fileId: "1", size: 5, sha256: "b".repeat(64) },
        ]),
      ],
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
    mkdirSync(join(dir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"));
    writeFileSync(
      join(dir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "1"),
      "hello",
    );
    process.env.CONTENT_ROOT = dir;
    process.env.LIVE_LISTEN_HOST = "127.0.0.1";
    process.env.LIVE_PORT = String(livePort);
    live = startLiveServer(db);
    await new Promise((resolve) => live.once("listening", resolve));
    const liveGet = (host) =>
      new Promise((resolve, reject) => {
        const req = http.get(
          { host: "127.0.0.1", port: livePort, path: "/", headers: { host } },
          (res) => {
            const chunks = [];
            res.on("data", (chunk) => chunks.push(chunk));
            res.on("end", () =>
              resolve({
                status: res.statusCode,
                body: Buffer.concat(chunks).toString(),
              }),
            );
          },
        );
        req.on("error", reject);
      });
    const [domainB] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'b.example.test','platform','Active') RETURNING id",
      [a.id, s.id],
    );
    await db.query(
      "INSERT INTO publications(domain_id,site_id,state) VALUES ($1,$2,'Online')",
      [domainB.id, s.id],
    );
    const [credential] = await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
      [a.id, "c".repeat(64)],
    );
    const auth = { credentialId: credential.id, tokenHash: "c".repeat(64) };
    const approval = await requestPublication(
      db,
      auth,
      s.id,
      o.id,
      "status-rollback",
      "Rollback",
      v.id,
    );
    assert.equal(
      await decidePublication(db, hash, approval.id, "Approved"),
      true,
    );
    assert.equal(await offlinePublication(db, hash, domainB.id), true);
    const apply = () =>
      applyPublication(db, auth, approval.id, s.id, o.id, "Rollback", v.id);
    assert.deepEqual(await apply(), { failure: "binding_changed" });
    assert.deepEqual(await apply(), { failure: "binding_changed" });
    const [domainC] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'c.example.test','platform','Active') RETURNING id",
      [a.id, s.id],
    );
    assert.equal((await liveGet("status.example.test")).status, 200);
    assert.equal((await liveGet("status.example.test")).body, "hello");
    assert.equal((await liveGet("b.example.test")).status, 404);
    assert.equal((await liveGet("c.example.test")).status, 404);
    const after = await siteStatus(db, a.id, s.id);
    assert.equal(after.site.current_version_id, v.id);
    assert.equal(
      after.hosts.find((h) => h.id === domainB.id).publication_state,
      "Offline",
    );
    assert.equal(after.hosts.find((h) => h.id === domainC.id).live, null);
    const failures = after.history.filter(
      (h) => h.kind === "publication failure",
    );
    assert.equal(failures.length, 1);
    assert.equal(
      failures[0].outcome,
      "Rollback failed: Approval binding changed",
    );
    assert.ok(failures[0].occurred_at);
    assert.ok(
      after.history.some(
        (h) => h.kind === "publication" && h.outcome === "Offline",
      ),
    );
    await db.query(
      "UPDATE publication_failures SET reason='private-internal-value' WHERE approval_id=$1",
      [approval.id],
    );
    const masked = await siteStatus(db, a.id, s.id);
    assert.equal(
      masked.history.find((h) => h.kind === "publication failure").outcome,
      "Rollback failed: Publication could not be applied",
    );
    await db.query(
      "UPDATE publication_failures SET reason='approval_expired' WHERE approval_id=$1",
      [approval.id],
    );
    assert.equal(
      (await siteStatus(db, a.id, s.id)).history.find(
        (h) => h.kind === "publication failure",
      ).outcome,
      "Rollback failed: Approval expired",
    );
    await db.query(
      "UPDATE publication_failures SET reason='binding_changed' WHERE approval_id=$1",
      [approval.id],
    );
    const published = await requestPublication(
      db,
      auth,
      s.id,
      o.id,
      "status-publish",
    );
    assert.equal(
      await decidePublication(db, hash, published.id, "Approved"),
      true,
    );
    await applyPublication(db, auth, published.id, s.id, o.id);
    const rollback = await requestPublication(
      db,
      auth,
      s.id,
      o.id,
      "status-rollback-success",
      "Rollback",
      v.id,
    );
    assert.equal(
      await decidePublication(db, hash, rollback.id, "Approved"),
      true,
    );
    await applyPublication(db, auth, rollback.id, s.id, o.id, "Rollback", v.id);
    const outcomes = (await siteStatus(db, a.id, s.id)).history
      .filter((h) => h.kind === "publication")
      .map((h) => h.outcome);
    assert.ok(outcomes.includes("Published"));
    assert.ok(outcomes.includes("Rolled back"));
    const env = {
      ...process.env,
      PUBLIC_ORIGIN: `http://localhost:${appPort}`,
      TRUSTED_PROXY_IP: "127.0.0.1",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "25",
      SMTP_FROM: "test@example.test",
      PORT: String(appPort),
      PLATFORM_BASE_DOMAIN: "sites.example.com",
      TLS_PERMISSION_HOST: "127.0.0.1",
      TLS_PERMISSION_PORT: String(tlsPort),
      PREVIEW_BASE_DOMAIN: "previews.example.org",
      PREVIEW_LISTEN_HOST: "127.0.0.1",
      PREVIEW_PORT: String(previewPort),
      CONTENT_ROOT: dir,
      SERVICE_HOST: "app.example.net",
      LIVE_LISTEN_HOST: "",
    };
    for (const name of ["TERMS", "RULES", "DISCLAIMERS"]) {
      env[`POLICY_${name}_VERSION`] = "v1";
      env[`POLICY_${name}_TEXT`] = "text";
    }
    let appLog = "";
    app = spawn("node", ["build/main.js"], {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    app.stdout.on("data", (chunk) => {
      appLog += chunk;
    });
    app.stderr.on("data", (chunk) => {
      appLog += chunk;
    });
    let response;
    for (let i = 0; i < 100; i++) {
      if (app.exitCode !== null) throw new Error(`App exited: ${appLog}`);
      try {
        response = await fetch(`http://127.0.0.1:${appPort}/health`);
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    assert.ok(response?.ok, `App did not become ready: ${appLog}`);
    const get = (path) =>
      fetch(`http://127.0.0.1:${appPort}${path}`, {
        headers: { cookie: `__Host-session=${raw}` },
      });
    const page = await get(`/sites/${s.id}`);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /Open live site/);
    assert.match(html, /Create preview/);
    assert.match(html, /Failed/);
    assert.match(html, /Rollback failed: Approval binding changed/);
    assert.match(
      await (await get("/dashboard")).text(),
      new RegExp(`/sites/${s.id}`),
    );
    const remove = (site, version, origin = `http://localhost:${appPort}`) =>
      fetch(
        `http://127.0.0.1:${appPort}/sites/${site}/versions/${version}/remove`,
        {
          method: "POST",
          redirect: "manual",
          headers: { cookie: `__Host-session=${raw}`, origin },
        },
      );
    assert.equal(
      (await remove(s.id, v.id, "http://foreign.example")).status,
      403,
    );
    assert.equal((await remove(s.id, v.id)).status, 409);
    assert.equal((await liveGet("status.example.test")).body, "hello");
    const [removable] = await db.query(
      "INSERT INTO site_versions(site_id,artifact_id) VALUES ($1,$2) RETURNING id",
      [s.id, art.id],
    );
    assert.equal((await remove(s.id, removable.id)).status, 302);
    assert.equal((await remove(s.id, removable.id)).status, 302);
    assert.equal(
      (
        await db.query("SELECT removal_reason FROM site_versions WHERE id=$1", [
          removable.id,
        ])
      )[0].removal_reason,
      "manual",
    );
    assert.equal((await liveGet("status.example.test")).body, "hello");
    assert.equal((await remove("999999", removable.id)).status, 403);
    const absent = await get("/sites/999999");
    assert.equal(absent.status, 404);
    await db.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [a.id]);
    const inactive = await (await get(`/sites/${s.id}`)).text();
    assert.doesNotMatch(inactive, /Create preview/);
    assert.doesNotMatch(inactive, /Remove version/);
    assert.equal((await remove(s.id, removable.id)).status, 403);
    assert.match(inactive, /Open live site/);
    await db.query("UPDATE domains SET state='Inactive' WHERE id=$1", [d.id]);
    assert.equal((await siteStatus(db, a.id, s.id)).hosts[0].live, false);
  } finally {
    if (app && app.exitCode === null) {
      const stopped = new Promise((resolve) => app.once("exit", resolve));
      app.kill();
      const timer = setTimeout(() => app.kill("SIGKILL"), 3000);
      await stopped;
      clearTimeout(timer);
    }
    if (live) await new Promise((resolve) => live.close(resolve));
    if (db?.isInitialized) await db.destroy();
    if (started)
      execFileSync("pg_ctl", ["-D", dir, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    rmSync(dir, { recursive: true, force: true });
  }
});
