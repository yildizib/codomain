const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
const { previewBase, startPreviewServer } = require("../build/preview");

test("preview origin isolation, expiry, revocation and nested asset checks", async () => {
  process.env.PREVIEW_BASE_DOMAIN = "preview.example.net";
  process.env.SERVICE_HOST = "service.example.com";
  process.env.PLATFORM_BASE_DOMAIN = "sites.example.com";
  process.env.PREVIEW_LISTEN_HOST =
    process.env.PREVIEW_TEST_CADDY === "1" ? "0.0.0.0" : "127.0.0.1";
  process.env.PREVIEW_PORT = "28444";
  const root = mkdtempSync(join(tmpdir(), "codomain-preview-"));
  process.env.CONTENT_ROOT = root;
  const storage = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    host = "b".repeat(32),
    token = "c".repeat(64);
  mkdirSync(join(root, storage));
  writeFileSync(join(root, storage, "1"), "<h1>hello</h1>");
  writeFileSync(join(root, storage, "2"), "body{}");
  let active = true;
  const db = {
    query: async (_sql, args) =>
      active &&
      args[0] === host &&
      args[1] === createHash("sha256").update(token).digest("hex")
        ? [
            {
              storage_key: storage,
              manifest: [
                { path: "index.html", fileId: "1", size: 14 },
                { path: "css/app.css", fileId: "2", size: 6 },
              ],
            },
          ]
        : [],
  };
  const server = startPreviewServer(db);
  const get = (path, cookie, hostname = `${host}.preview.example.net`) =>
    new Promise((resolve, reject) => {
      const request = require("node:http").get(
        {
          hostname: "127.0.0.1",
          port: 28444,
          path,
          headers: { host: hostname, ...(cookie ? { cookie } : {}) },
        },
        (response) => {
          const chunks = [];
          response.on("data", (chunk) => chunks.push(chunk));
          response.on("end", () =>
            resolve({
              status: response.statusCode,
              headers: {
                get: (name) => {
                  const value = response.headers[name];
                  return Array.isArray(value) ? value.join(";") : value;
                },
              },
              text: async () => Buffer.concat(chunks).toString(),
            }),
          );
        },
      );
      request.on("error", reject);
    });
  try {
    assert.equal(previewBase(), "preview.example.net");
    process.env.PREVIEW_BASE_DOMAIN = "preview.example.com";
    assert.throws(() => previewBase(), /separate registrable domain/);
    process.env.PREVIEW_BASE_DOMAIN = "preview.example.net";
    assert.equal((await get("/")).status, 404);
    const opening = await get(`/open/${token}`);
    assert.equal(opening.status, 303);
    assert.equal(opening.headers.get("location"), "/");
    assert.equal(opening.headers.get("referrer-policy"), "no-referrer");
    assert.match(
      opening.headers.get("content-security-policy"),
      /(?:^|;)\s*worker-src 'none'(?:;|$)/,
    );
    assert.equal(opening.headers.get("cache-control"), "no-store");
    const cookie = opening.headers.get("set-cookie");
    assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
    assert.doesNotMatch(cookie, /Domain=/i);
    assert.equal(await (await get("/", cookie)).text(), "<h1>hello</h1>");
    assert.equal(await (await get("/css/app.css", cookie)).text(), "body{}");
    assert.equal(
      (
        await get(
          "/css/app.css",
          cookie,
          `${"d".repeat(32)}.preview.example.net`,
        )
      ).status,
      404,
    );
    if (process.env.PREVIEW_TEST_CADDY === "1") {
      const { execFileSync } = require("node:child_process");
      const certDir = mkdtempSync(join(process.cwd(), ".preview-tls-"));
      const name = `codomain-preview-test-${process.pid}`;
      try {
        execFileSync(
          "openssl",
          [
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            join(certDir, "key.pem"),
            "-out",
            join(certDir, "cert.pem"),
            "-days",
            "1",
            "-subj",
            `/CN=${host}.preview.example.net`,
            "-addext",
            `subjectAltName=DNS:${host}.preview.example.net`,
          ],
          { stdio: "ignore" },
        );
        writeFileSync(
          join(certDir, "Caddyfile"),
          `:8443 {\n tls /tls/cert.pem /tls/key.pem\n @preview host *.preview.example.net\n handle @preview {\n reverse_proxy host.docker.internal:28444\n }\n respond 404\n}\n`,
        );
        execFileSync(
          "docker",
          [
            "run",
            "-d",
            "--rm",
            "--name",
            name,
            "-p",
            "127.0.0.1:28445:8443",
            "-v",
            `${certDir}:/tls:ro`,
            "caddy:2.10.2-alpine",
            "caddy",
            "run",
            "--config",
            "/tls/Caddyfile",
          ],
          { stdio: "ignore" },
        );
        const ca = require("node:fs").readFileSync(join(certDir, "cert.pem"));
        const httpsGet = (path) =>
          new Promise((resolve, reject) => {
            const request = require("node:https").get(
              {
                hostname: `${host}.preview.example.net`,
                port: 28445,
                path,
                ca,
                lookup: (_name, opts, callback) =>
                  opts.all
                    ? callback(null, [{ address: "127.0.0.1", family: 4 }])
                    : callback(null, "127.0.0.1", 4),
                headers: { cookie },
              },
              (response) => {
                const chunks = [];
                response.on("data", (x) => chunks.push(x));
                response.on("end", () =>
                  resolve({
                    status: response.statusCode,
                    body: Buffer.concat(chunks).toString(),
                  }),
                );
              },
            );
            request.on("error", reject);
          });
        let result;
        for (let i = 0; i < 100; i++) {
          try {
            result = await httpsGet("/css/app.css");
            break;
          } catch {}
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        assert.deepEqual(result, { status: 200, body: "body{}" });
        active = false;
        assert.equal((await httpsGet("/css/app.css")).status, 404);
      } finally {
        try {
          execFileSync("docker", ["kill", name], { stdio: "ignore" });
        } catch {}
        rmSync(certDir, { recursive: true, force: true });
      }
    }
    active = false;
    assert.equal((await get("/css/app.css", cookie)).status, 404);
    assert.equal((await get(`/open/${token}`)).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  }
});

test("verified owner issues and revokes previews transactionally", async () => {
  const { execFileSync, spawn } = require("node:child_process");
  const { DataSource } = require("typeorm");
  const {
    issuePreview,
    revokePreview,
    listPreviewArtifacts,
    previewTtlSeconds,
  } = require("../build/preview");
  const dir = mkdtempSync(join(tmpdir(), "codomain-preview-pg-"));
  process.env.PREVIEW_BASE_DOMAIN = "preview.example.net";
  process.env.SERVICE_HOST = "service.example.com";
  process.env.PLATFORM_BASE_DOMAIN = "sites.example.com";
  let app;
  const db = new DataSource({
    type: "postgres",
    url: "postgres://localhost:28439/postgres",
  });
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
        "-p 28439 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    await db.initialize();
    await db.query(
      `CREATE TABLE product_settings(key text primary key,integer_value integer not null); INSERT INTO product_settings VALUES ('platform_subdomain_allowance',5); CREATE TABLE accounts(id bigint primary key,status text,verified_at timestamptz); CREATE TABLE sessions(token_hash text primary key,account_id bigint references accounts(id),expires_at timestamptz); CREATE TABLE sites(id bigint primary key,account_id bigint,name text); CREATE TABLE domains(id bigint primary key,account_id bigint,site_id bigint,hostname text); CREATE TABLE publications(domain_id bigint,site_id bigint,state text); CREATE TABLE upload_sessions(id bigint primary key,account_id bigint,site_id bigint); CREATE TABLE upload_operations(id bigint primary key,upload_id bigint,state text); CREATE TABLE sealed_artifacts(id bigint primary key,operation_id bigint); CREATE TABLE previews(id bigint generated always as identity primary key,artifact_id bigint,host_label text unique,token_hash text,expires_at timestamptz,revoked_at timestamptz,created_at timestamptz default now()); CREATE TABLE preview_history(id bigint generated always as identity primary key,preview_id bigint references previews(id),previous_state text,new_state text,actor text,source text);`,
    );
    await db.query(
      `INSERT INTO accounts VALUES (1,'Active',now()),(2,'Active',now()),(3,'Inactive',now()),(4,'Active',null); INSERT INTO sessions VALUES ('owner',1,now()+interval '1 hour'),('foreign',2,now()+interval '1 hour'),('inactive',3,now()+interval '1 hour'),('unverified',4,now()+interval '1 hour'),('expired',1,now()-interval '1 hour'); INSERT INTO sites VALUES (5,1,'owner site'); INSERT INTO upload_sessions VALUES (6,1,5); INSERT INTO upload_operations VALUES (7,6,'Ready'),(8,6,'Pending'); INSERT INTO sealed_artifacts VALUES (9,7),(10,8);`,
    );
    await db.query(
      "ALTER TABLE accounts ADD COLUMN recovery_recipient text, ADD COLUMN role text NOT NULL DEFAULT 'customer'",
    );
    for (const session of ["foreign", "inactive", "unverified", "expired"])
      assert.equal(await issuePreview(db, session, "9"), undefined);
    assert.equal(await issuePreview(db, "owner", "10"), undefined);
    const sessionTokens = ["1", "2", "3"].map((x) => x.repeat(64));
    for (let i = 0; i < sessionTokens.length; i++)
      await db.query(
        "INSERT INTO sessions VALUES ($1,$2,now()+interval '1 hour')",
        [createHash("sha256").update(sessionTokens[i]).digest("hex"), i + 1],
      );
    const appEnv = {
      ...process.env,
      DATABASE_URL: "postgres://localhost:28439/postgres",
      PUBLIC_ORIGIN: "http://localhost:28446",
      TRUSTED_PROXY_IP: "127.0.0.1",
      PORT: "28446",
      LISTEN_HOST: "127.0.0.1",
      TLS_PERMISSION_HOST: "127.0.0.1",
      TLS_PERMISSION_PORT: "28447",
      PREVIEW_LISTEN_HOST: "127.0.0.1",
      PREVIEW_PORT: "28448",
      CONTENT_ROOT: dir,
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "25",
      SMTP_FROM: "test@example.com",
      POLICY_TERMS_VERSION: "v1",
      POLICY_TERMS_TEXT: "terms",
      POLICY_RULES_VERSION: "v1",
      POLICY_RULES_TEXT: "rules",
      POLICY_DISCLAIMERS_VERSION: "v1",
      POLICY_DISCLAIMERS_TEXT: "disclaimers",
    };
    app = spawn("node", ["build/main.js"], { env: appEnv, stdio: "ignore" });
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch("http://127.0.0.1:28446/health")).status === 200) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(ready);
    const dashboard = async (token) =>
      (
        await fetch("http://127.0.0.1:28446/dashboard", {
          headers: { cookie: `__Host-session=${token}` },
        })
      ).text();
    const ownedDashboard = await dashboard(sessionTokens[0]);
    assert.match(ownedDashboard, /owner site/);
    assert.match(ownedDashboard, /name="artifact_id" value="9"/);
    assert.doesNotMatch(ownedDashboard, /value="10"/);
    assert.doesNotMatch(await dashboard(sessionTokens[1]), /owner site/);
    assert.doesNotMatch(await dashboard(sessionTokens[2]), /owner site/);
    const items = await listPreviewArtifacts(db, "owner");
    assert.deepEqual(items, [
      {
        artifact_id: "9",
        site_id: "5",
        site_name: "owner site",
        operation_id: "7",
      },
    ]);
    for (const session of ["foreign", "inactive", "unverified", "expired"])
      assert.deepEqual(await listPreviewArtifacts(db, session), []);
    process.env.PREVIEW_TTL_SECONDS = "120";
    assert.equal(previewTtlSeconds(), 120);
    for (const invalid of ["0", "8640000000001", "1.5", "bad"]) {
      process.env.PREVIEW_TTL_SECONDS = invalid;
      assert.throws(() => previewTtlSeconds());
    }
    process.env.PREVIEW_TTL_SECONDS = "1";
    assert.equal(previewTtlSeconds(), 1);
    process.env.PREVIEW_TTL_SECONDS = "120";
    const first = await issuePreview(db, "owner", "9");
    const second = await issuePreview(db, "owner", "9");
    assert.notEqual(new URL(first.url).hostname, new URL(second.url).hostname);
    const secret = new URL(first.url).pathname.split("/").pop();
    const [stored] = await db.query(
      "SELECT token_hash FROM previews WHERE id=$1",
      [first.id],
    );
    assert.notEqual(stored.token_hash, secret);
    const [expiry] = await db.query(
      "SELECT EXTRACT(EPOCH FROM (expires_at-created_at))::int AS seconds FROM previews WHERE id=$1",
      [first.id],
    );
    assert.equal(expiry.seconds, 120);
    await db.query(
      "CREATE FUNCTION fail_preview_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'history failure'; END $$; CREATE TRIGGER fail_history BEFORE INSERT ON preview_history FOR EACH ROW EXECUTE FUNCTION fail_preview_history()",
    );
    await assert.rejects(() => revokePreview(db, "owner", first.id));
    assert.equal(
      (
        await db.query("SELECT revoked_at FROM previews WHERE id=$1", [
          first.id,
        ])
      )[0].revoked_at,
      null,
    );
    const before = (
      await db.query("SELECT count(*)::int AS n FROM previews")
    )[0].n;
    await assert.rejects(() => issuePreview(db, "owner", "9"));
    assert.equal(
      (await db.query("SELECT count(*)::int AS n FROM previews"))[0].n,
      before,
    );
    await db.query(
      "DROP TRIGGER fail_history ON preview_history; DROP FUNCTION fail_preview_history()",
    );
    assert.equal(await revokePreview(db, "foreign", first.id), false);
    assert.equal(await revokePreview(db, "owner", first.id), true);
    assert.equal(await revokePreview(db, "owner", first.id), false);
    assert.deepEqual(
      await db.query(
        "SELECT previous_state,new_state,actor,source FROM preview_history WHERE preview_id=$1 ORDER BY id",
        [first.id],
      ),
      [
        {
          previous_state: null,
          new_state: "Active",
          actor: "customer",
          source: "dashboard",
        },
        {
          previous_state: "Active",
          new_state: "Revoked",
          actor: "customer",
          source: "dashboard",
        },
      ],
    );
    delete process.env.PREVIEW_TTL_SECONDS;
  } finally {
    if (app && app.exitCode === null) {
      app.kill();
      await new Promise((resolve) => app.on("exit", resolve));
    }
    if (db.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "stop", "-m", "immediate"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
