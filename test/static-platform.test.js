const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const http = require("node:http");
const { once } = require("node:events");
const {
  issuePreview,
  previewBase,
  revokePreview,
  startPreviewServer,
} = require("../build/preview");
const { startLiveServer } = require("../build/live");
const { startTlsPermission } = require("../build/tls-permission");
const { checkStaticPilotCollisions } = require("../build/static-profile");
const { checkSubdomainAvailability } = require("../build/subdomains");

const digest = (text) => createHash("sha256").update(text).digest("hex");
const request = (server, host, path, cookie) =>
  new Promise((resolve, reject) => {
    const req = http.get(
      {
        hostname: "127.0.0.1",
        port: server.address().port,
        path,
        headers: { host, ...(cookie ? { cookie } : {}) },
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString(),
          }),
        );
      },
    );
    req.on("error", reject);
  });

test("static pilot preflight and namespace fail closed", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "codomain-selected-"));
  mkdirSync(join(root, "selected"), { mode: 0o700 });
  process.env.HTTPS_ROOT = root;
  t.after(() => rmSync(root, { recursive: true, force: true }));
  process.env.STATIC_PLATFORM_PREVIEW = "true";
  process.env.PLATFORM_BASE_DOMAIN = "sites.example.com";
  process.env.PREVIEW_BASE_DOMAIN = "sites.example.com";
  process.env.SERVICE_HOST = "sites.example.com";
  assert.equal(previewBase(), "sites.example.com");
  let collision = false;
  let legacy = false;
  const db = {
    query: async (sql) => [
      { found: sql.includes("FROM domains") ? collision : legacy },
    ],
  };
  await checkStaticPilotCollisions(db);
  collision = true;
  await assert.rejects(checkStaticPilotCollisions(db), /collision/);
  collision = false;
  legacy = true;
  await assert.rejects(checkStaticPilotCollisions(db), /legacy previews/);
  process.env.PREVIEW_LEGACY_BASE_DOMAIN = "preview.example.net";
  await checkStaticPilotCollisions(db);
  process.env.PREVIEW_LEGACY_BASE_DOMAIN = "preview.example.com";
  assert.throws(previewBase, /legacy preview domain/);
  delete process.env.PREVIEW_LEGACY_BASE_DOMAIN;
  await assert.rejects(
    checkSubdomainAvailability({}, {}, `pv-${"a".repeat(32)}`),
    (error) => error.code === "reserved",
  );
  process.env.STATIC_PLATFORM_PREVIEW = "invalid";
  assert.throws(previewBase, /STATIC_PLATFORM_PREVIEW/);
});

test("pilot preview exchanges capability, authorizes each static asset, and isolates existing live content", async () => {
  process.env.STATIC_PLATFORM_PREVIEW = "true";
  process.env.PLATFORM_BASE_DOMAIN = "sites.example.com";
  process.env.PREVIEW_BASE_DOMAIN = "sites.example.com";
  process.env.SERVICE_HOST = "sites.example.com";
  process.env.PREVIEW_LISTEN_HOST = "127.0.0.1";
  process.env.LIVE_LISTEN_HOST = "127.0.0.1";
  process.env.PREVIEW_PORT = "0";
  process.env.LIVE_PORT = "0";
  const root = mkdtempSync(join(tmpdir(), "codomain-static-"));
  process.env.CONTENT_ROOT = root;
  const key = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  mkdirSync(join(root, key));
  writeFileSync(join(root, key, "1"), "<p>hello</p>");
  writeFileSync(join(root, key, "2"), "body{}");
  writeFileSync(join(root, key, "3"), "text");
  const manifest = [
    { path: "index.html", fileId: "1", size: 12 },
    { path: "app.css", fileId: "2", size: 6 },
    { path: "app.js", fileId: "3", size: 4 },
  ];
  const label = `pv-${"a".repeat(32)}`;
  const host = `${label}.sites.example.com`;
  const token = "b".repeat(64);
  let sessionHash;
  let active = true;
  const preview = startPreviewServer({
    query: async (sql, args) => {
      if (!active || args[0] !== label) return [];
      if (sql.startsWith("UPDATE")) {
        if (args[1] !== digest(token)) return [];
        sessionHash = args[2];
        return [{ id: "1" }];
      }
      if (args[1] !== (args[2] ? sessionHash : digest(token))) return [];
      return [{ storage_key: key, manifest, remaining_seconds: 120 }];
    },
  });
  const live = startLiveServer({
    query: async (_sql, [name]) =>
      name === "new.sites.example.com" || name === "old.sites.example.com"
        ? [
            {
              storage_key: key,
              manifest,
              static_platform: name.startsWith("new."),
            },
          ]
        : [],
  });
  await Promise.all([once(preview, "listening"), once(live, "listening")]);
  try {
    assert.equal((await request(preview, host, "/")).status, 404);
    assert.equal((await request(preview, host, "/app.css")).status, 404);
    const opening = await request(preview, host, `/open/${token}`);
    assert.equal(opening.status, 303);
    assert.equal(opening.headers.location, "/");
    const cookie = opening.headers["set-cookie"][0];
    assert.match(cookie, /Secure; HttpOnly; SameSite=Strict; Max-Age=120/);
    assert.doesNotMatch(cookie, new RegExp(token));
    assert.doesNotMatch(cookie, /Domain=/i);
    assert.match(
      opening.headers["content-security-policy"],
      /script-src 'none'/,
    );
    assert.match(
      opening.headers["content-security-policy"],
      /form-action 'none'/,
    );
    const policy = opening.headers["content-security-policy"];
    assert.match(policy, /(?:^|;)\s*sandbox allow-same-origin(?:;|$)/);
    assert.doesNotMatch(policy, /allow-scripts|allow-forms/);
    assert.match(policy, /worker-src 'none'/);
    assert.match(policy, /object-src 'none'/);
    assert.match(policy, /frame-src 'none'/);
    assert.match(policy, /connect-src 'none'/);
    assert.equal(
      (await request(preview, host, "/", cookie)).body,
      "<p>hello</p>",
    );
    assert.equal(
      (await request(preview, host, "/app.css", cookie)).body,
      "body{}",
    );
    assert.equal((await request(preview, host, "/app.js", cookie)).status, 404);
    assert.equal(
      (
        await request(
          preview,
          `pv-${"c".repeat(32)}.sites.example.com`,
          "/",
          cookie,
        )
      ).status,
      404,
    );
    const newHtml = await request(live, "new.sites.example.com", "/");
    assert.equal(newHtml.body, "<p>hello</p>");
    assert.equal(
      newHtml.headers["content-security-policy"],
      opening.headers["content-security-policy"],
    );
    assert.equal(
      (await request(live, "new.sites.example.com", "/app.js")).status,
      404,
    );
    assert.equal(
      (await request(live, "old.sites.example.com", "/app.js")).body,
      "text",
    );
    active = false;
    assert.equal(
      (await request(preview, host, "/app.css", cookie)).status,
      404,
    );
  } finally {
    await Promise.all([
      new Promise((resolve) => preview.close(resolve)),
      new Promise((resolve) => live.close(resolve)),
    ]);
    rmSync(root, { recursive: true, force: true });
  }
});

test("TLS permission separates reserved preview labels from allocated platform and legacy names", async () => {
  process.env.STATIC_PLATFORM_PREVIEW = "true";
  process.env.PLATFORM_BASE_DOMAIN = "sites.example.com";
  process.env.PREVIEW_BASE_DOMAIN = "sites.example.com";
  process.env.PREVIEW_LEGACY_BASE_DOMAIN = "preview.example.net";
  process.env.PLATFORM_LEGACY_BASE_DOMAINS = "old.example.com";
  process.env.SERVICE_HOST = "sites.example.com";
  process.env.TLS_PERMISSION_HOST = "127.0.0.1";
  process.env.TRUSTED_PROXY_IP = "127.0.0.1";
  process.env.TLS_PERMISSION_PORT = "0";
  const label = `pv-${"a".repeat(32)}`;
  const queries = [];
  const server = startTlsPermission({
    query: async (sql, [arg]) => {
      queries.push([sql.includes("FROM previews"), arg]);
      return [
        label,
        "live.sites.example.com",
        "live.old.example.com",
        `${label}.old.example.com`,
        `${label}.sites.example.com`,
        "b".repeat(32),
      ].includes(arg)
        ? [{}]
        : [];
    },
  });
  await once(server, "listening");
  const ask = (host) =>
    request(server, "localhost", `/tls/permission?domain=${host}`);
  try {
    assert.equal((await ask(`${label}.sites.example.com`)).status, 200);
    assert.equal((await ask("live.sites.example.com")).status, 200);
    assert.equal((await ask("live.old.example.com")).status, 200);
    assert.equal((await ask(`${label}.old.example.com`)).status, 200);
    assert.equal(
      (await ask(`${"b".repeat(32)}.preview.example.net`)).status,
      200,
    );
    assert.equal(
      (await ask(`pv-${"c".repeat(32)}.sites.example.com`)).status,
      403,
    );
    assert.equal((await ask("unallocated.other.example.com")).status, 403);
    assert.deepEqual(
      queries.map(([isPreview]) => isPreview),
      [true, false, false, false, true, true],
    );
    process.env.STATIC_PLATFORM_PREVIEW = "false";
    assert.equal((await ask(`${label}.sites.example.com`)).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("PostgreSQL pilot sessions expire and revoke independently of capability", async () => {
  const { execFileSync } = require("node:child_process");
  const { database } = require("../build/database");
  const dir = mkdtempSync(join(tmpdir(), "codomain-static-pg-"));
  process.env.STATIC_PLATFORM_PREVIEW = "true";
  process.env.PLATFORM_BASE_DOMAIN = "sites.example.com";
  process.env.PREVIEW_BASE_DOMAIN = "sites.example.com";
  process.env.SERVICE_HOST = "sites.example.com";
  delete process.env.PREVIEW_LEGACY_BASE_DOMAIN;
  process.env.PREVIEW_LISTEN_HOST = "127.0.0.1";
  process.env.PREVIEW_PORT = "0";
  process.env.CONTENT_ROOT = dir;
  process.env.HTTPS_ROOT = join(dir, "https");
  mkdirSync(process.env.HTTPS_ROOT, { mode: 0o700 });
  mkdirSync(join(process.env.HTTPS_ROOT, "selected"), { mode: 0o700 });
  process.env.DATABASE_URL = "postgres://localhost:28697/postgres";
  const key = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  let db;
  let server;
  try {
    execFileSync(
      "initdb",
      ["-D", join(dir, "pg"), "-A", "trust", "--no-locale"],
      { stdio: "ignore" },
    );
    execFileSync(
      "pg_ctl",
      [
        "-D",
        join(dir, "pg"),
        "-o",
        "-p 28697 -h 127.0.0.1",
        "-l",
        join(dir, "pg.log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    await db.runMigrations({ transaction: "all" });
    const [account] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('pilot@example.test','x','127.0.0.1',now()) RETURNING id",
    );
    const [site] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'pilot') RETURNING id",
      [account.id],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ('owner',$1,now()+interval '1 hour')",
      [account.id],
    );
    const [upload] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'pilot','x','Accepted') RETURNING id",
      [account.id, site.id],
    );
    const [operation] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
      [upload.id],
    );
    const [artifact] = await db.query(
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,$2,$3::jsonb) RETURNING id",
      [
        operation.id,
        key,
        JSON.stringify([{ path: "index.html", fileId: "1", size: 5 }]),
      ],
    );
    mkdirSync(join(dir, key));
    writeFileSync(join(dir, key, "1"), "hello");
    await checkStaticPilotCollisions(db);
    const issued = await issuePreview(db, "owner", artifact.id);
    const url = new URL(issued.url);
    assert.match(url.hostname, /^pv-[a-f0-9]{32}\.sites\.example\.com$/);
    server = startPreviewServer(db);
    await once(server, "listening");
    const opening = await request(server, url.hostname, url.pathname);
    assert.equal(opening.status, 303);
    const cookie = opening.headers["set-cookie"][0];
    assert.equal(
      (await request(server, url.hostname, "/", cookie)).body,
      "hello",
    );
    await db.query(
      "UPDATE previews SET session_expires_at=now()-interval '1 second' WHERE id=$1",
      [issued.id],
    );
    assert.equal(
      (await request(server, url.hostname, "/", cookie)).status,
      404,
    );
    const reopened = await request(server, url.hostname, url.pathname);
    assert.equal(reopened.status, 303);
    assert.equal(await revokePreview(db, "owner", issued.id), true);
    assert.equal(
      (
        await request(
          server,
          url.hostname,
          "/",
          reopened.headers["set-cookie"][0],
        )
      ).status,
      404,
    );
    assert.equal(
      (await request(server, url.hostname, url.pathname)).status,
      404,
    );
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", join(dir, "pg"), "stop", "-m", "fast"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
