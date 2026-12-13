const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const { join } = require("node:path");
const { once } = require("node:events");
const { createHash, randomBytes } = require("node:crypto");
const { database } = require("../build/database");
const { issuePreview, startPreviewServer } = require("../build/preview");
const { startLiveServer } = require("../build/live");
const { startTlsPermission } = require("../build/tls-permission");

test(
  "pilot Caddy routes PostgreSQL-authorized names over trusted local TLS",
  { skip: process.env.T18_CADDY_FIXTURE !== "1", timeout: 60000 },
  async () => {
    const dir = fs.mkdtempSync(join(process.cwd(), ".t18-caddy-fixture-"));
    const name = `codomain-t18-${randomBytes(6).toString("hex")}`;
    let db;
    const servers = [];
    let started = false;
    let pgStarted = false;
    const listen = async (server) => {
      servers.push(server);
      server.listen(0, "0.0.0.0");
      await once(server, "listening");
      return server.address().port;
    };
    const freePort = async () => {
      const server = http.createServer();
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const port = server.address().port;
      await new Promise((resolve) => server.close(resolve));
      return port;
    };
    const pgPort = await freePort();
    const caddyPort = await freePort();
    const base = "sites.example.com";
    const key = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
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
          `-p ${pgPort} -h 127.0.0.1`,
          "-l",
          join(dir, "pg.log"),
          "start",
        ],
        { stdio: "ignore" },
      );
      pgStarted = true;
      Object.assign(process.env, {
        DATABASE_URL: `postgres://localhost:${pgPort}/postgres`,
        STATIC_PLATFORM_PREVIEW: "true",
        PLATFORM_BASE_DOMAIN: base,
        PLATFORM_LEGACY_BASE_DOMAINS: "old.example.com",
        PREVIEW_BASE_DOMAIN: base,
        PREVIEW_LEGACY_BASE_DOMAIN: "preview.example.net",
        SERVICE_HOST: base,
        HTTPS_ROOT: dir,
        CONTENT_ROOT: join(dir, "content"),
        PREVIEW_LISTEN_HOST: "0.0.0.0",
        PREVIEW_PORT: "0",
        LIVE_LISTEN_HOST: "0.0.0.0",
        LIVE_PORT: "0",
        TLS_PERMISSION_HOST: "127.0.0.1",
        TLS_PERMISSION_PORT: "0",
        TRUSTED_PROXY_IP: "127.0.0.1",
      });
      db = database();
      await db.initialize();
      await db.runMigrations({ transaction: "all" });
      const [account] = await db.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('fixture@example.test','x','127.0.0.1',now()) RETURNING id",
      );
      const [site] = await db.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'fixture') RETURNING id",
        [account.id],
      );
      await db.query(
        "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ('owner',$1,now()+interval '1 hour')",
        [account.id],
      );
      const [domain] = await db.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,$3,'platform','Active') RETURNING id",
        [account.id, site.id, `live.${base}`],
      );
      const [upload] = await db.query(
        "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'fixture','x','Accepted') RETURNING id",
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
          JSON.stringify([
            { path: "index.html", fileId: "1", size: 5 },
            { path: "app.css", fileId: "2", size: 6 },
          ]),
        ],
      );
      const [version] = await db.query(
        "INSERT INTO site_versions(site_id,artifact_id) VALUES ($1,$2) RETURNING id",
        [site.id, artifact.id],
      );
      await db.query("UPDATE sites SET current_version_id=$1 WHERE id=$2", [
        version.id,
        site.id,
      ]);
      await db.query(
        "INSERT INTO publications(domain_id,site_id,state,static_platform) VALUES ($1,$2,'Online',true)",
        [domain.id, site.id],
      );
      const [old] = await db.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'legacy.old.example.com','platform','Active') RETURNING id",
        [account.id, site.id],
      );
      const [custom] = await db.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state,verified_at) VALUES ($1,$2,'customer.example.net','custom_domain','Active',now()) RETURNING id",
        [account.id, site.id],
      );
      await db.query(
        "INSERT INTO custom_certificates(domain_id,source,storage_key,fingerprint,not_before,not_after,state) VALUES ($1,'customer','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',$2,now()-interval '1 hour',now()+interval '1 day','Ready')",
        [custom.id, "a".repeat(64)],
      );
      await db.query(
        "INSERT INTO publications(domain_id,site_id,state) VALUES ($1,$3,'Online'),($2,$3,'Online')",
        [old.id, custom.id, site.id],
      );
      fs.mkdirSync(join(dir, "content", key), { recursive: true });
      fs.writeFileSync(join(dir, "content", key, "1"), "hello");
      fs.writeFileSync(join(dir, "content", key, "2"), "body{}");
      const issued = await issuePreview(db, "owner", artifact.id);
      const previewUrl = new URL(issued.url);
      const legacyLabel = "c".repeat(32);
      const legacyToken = "d".repeat(64);
      await db.query(
        "INSERT INTO previews(artifact_id,host_label,token_hash,expires_at) VALUES ($1,$2,$3,now()+interval '1 hour')",
        [
          artifact.id,
          legacyLabel,
          createHash("sha256").update(legacyToken).digest("hex"),
        ],
      );
      const preview = startPreviewServer(db);
      const live = startLiveServer(db);
      const permission = startTlsPermission(db);
      servers.push(preview, live, permission);
      await Promise.all([
        once(preview, "listening"),
        once(live, "listening"),
        once(permission, "listening"),
      ]);
      const permissionPort = permission.address().port;
      const shimPort = await listen(
        http.createServer((req, res) => {
          const proxy = http.request(
            {
              hostname: "127.0.0.1",
              port: permissionPort,
              path: req.url,
              method: req.method,
            },
            (upstream) => {
              res.writeHead(upstream.statusCode);
              upstream.pipe(res);
            },
          );
          proxy.on("error", () => {
            res.writeHead(503);
            res.end();
          });
          req.pipe(proxy);
        }),
      );
      const dashboardPort = await listen(
        http.createServer((_req, res) => res.end("dashboard")),
      );
      const mcpPort = await listen(
        http.createServer((_req, res) => res.end("mcp")),
      );
      const config = fs
        .readFileSync("deploy/Caddyfile.static-pilot", "utf8")
        .replace("admin unix//run/codomain-admin/admin.sock|0660", "admin off")
        .replace("172.29.18.3:3002", `host.docker.internal:${shimPort}`)
        .replaceAll(
          "172.29.18.3:3003",
          `host.docker.internal:${preview.address().port}`,
        )
        .replaceAll(
          "172.29.18.3:3004",
          `host.docker.internal:${live.address().port}`,
        )
        .replaceAll("172.29.18.3:3000", `host.docker.internal:${dashboardPort}`)
        .replaceAll("172.29.18.4:3001", `host.docker.internal:${mcpPort}`)
        .replaceAll(
          /issuer acme \{\s*dir https:\/\/acme-v02\.api\.letsencrypt\.org\/directory\s*\}/g,
          "issuer internal",
        );
      assert.doesNotMatch(config, /letsencrypt|172\.29\.18\./);
      fs.writeFileSync(join(dir, "Caddyfile"), config);
      fs.mkdirSync(join(dir, "selected"), { mode: 0o700 });
      fs.mkdirSync(join(dir, "data"), { recursive: true });
      execFileSync(
        "openssl",
        [
          "req",
          "-x509",
          "-newkey",
          "rsa:2048",
          "-nodes",
          "-keyout",
          join(dir, "custom.key"),
          "-out",
          join(dir, "custom.crt"),
          "-days",
          "1",
          "-subj",
          "/CN=customer.example.net",
          "-addext",
          "subjectAltName=DNS:customer.example.net",
        ],
        { stdio: "ignore" },
      );
      const customCa = fs.readFileSync(join(dir, "custom.crt"));
      fs.writeFileSync(
        join(dir, "selected", `${custom.id}.pem`),
        Buffer.concat([customCa, fs.readFileSync(join(dir, "custom.key"))]),
        { mode: 0o600 },
      );
      const startup = fs
        .readFileSync("deploy/caddy-start.sh", "utf8")
        .replace("172.29.18.3:3002", `host.docker.internal:${shimPort}`);
      fs.writeFileSync(join(dir, "caddy-start.sh"), startup);
      const dockerArgs = [
        "--name",
        name,
        "-p",
        `127.0.0.1:${caddyPort}:443`,
        "-v",
        `${dir}:/fixture`,
        "-v",
        `${join(dir, "Caddyfile")}:/etc/caddy/Caddyfile:ro`,
        "-v",
        `${join(dir, "data")}:/data`,
        "-v",
        `${join(dir, "selected")}:/srv/https/custom/selected:ro`,
        "-e",
        `SERVICE_HOST=${base}`,
        "-e",
        `PREVIEW_BASE_DOMAIN=${base}`,
        "-e",
        "PREVIEW_LEGACY_BASE_DOMAIN=preview.example.net",
        "-e",
        "STATIC_PLATFORM_PREVIEW=true",
        "-e",
        "CADDYFILE=Caddyfile.static-pilot",
        "--entrypoint",
        "sh",
        "caddy:2.10.2-alpine",
        "/fixture/caddy-start.sh",
      ];
      execFileSync("docker", ["run", "-d", "--rm", ...dockerArgs], {
        stdio: "ignore",
      });
      started = true;
      const root = join(
        dir,
        "data",
        "caddy",
        "pki",
        "authorities",
        "local",
        "root.crt",
      );
      for (let i = 0; i < 100 && !fs.existsSync(root); i++)
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.ok(fs.existsSync(root), "Caddy local fixture CA started");
      const ca = fs.readFileSync(root);
      const get = (hostname, path = "/", cookie, sni = hostname, trust = ca) =>
        new Promise((resolve, reject) => {
          const req = https.get(
            {
              hostname: "127.0.0.1",
              port: caddyPort,
              servername: sni,
              ca: trust,
              path,
              headers: { host: hostname, ...(cookie ? { cookie } : {}) },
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
      assert.equal((await get(base)).body, "dashboard");
      assert.equal((await get(base, "/mcp")).body, "mcp");
      assert.equal((await get(previewUrl.hostname, "/")).status, 404);
      const opening = await get(previewUrl.hostname, previewUrl.pathname);
      assert.equal(opening.status, 303);
      const cookie = opening.headers["set-cookie"][0];
      assert.equal(
        (await get(previewUrl.hostname, "/app.css", cookie)).body,
        "body{}",
      );
      assert.equal((await get(`live.${base}`)).body, "hello");
      assert.equal((await get("legacy.old.example.com")).body, "hello");
      assert.equal(
        (await get("customer.example.net", "/", undefined, undefined, customCa))
          .body,
        "hello",
      );
      const legacyHost = `${legacyLabel}.preview.example.net`;
      const legacyOpen = await get(legacyHost, `/open/${legacyToken}`);
      assert.equal(legacyOpen.status, 303);
      assert.equal(
        (await get(legacyHost, "/app.css", legacyOpen.headers["set-cookie"][0]))
          .body,
        "body{}",
      );
      assert.equal(
        (await get(`live.${base}`, "/", undefined, base)).status,
        421,
      );
      await assert.rejects(get(`unknown.${base}`));
      await assert.rejects(get("unknown.customer.example.net"));
      await new Promise((resolve) => preview.close(resolve));
      assert.equal(
        (await get(previewUrl.hostname, previewUrl.pathname)).status,
        502,
      );
      const logs = spawnSync("docker", ["logs", name], { encoding: "utf8" });
      assert.equal(logs.status, 0);
      assert.doesNotMatch(
        logs.stdout + logs.stderr,
        new RegExp(previewUrl.pathname),
      );
      execFileSync("docker", ["stop", name], { stdio: "ignore" });
      started = false;
      execFileSync(
        "openssl",
        [
          "req",
          "-x509",
          "-newkey",
          "rsa:2048",
          "-nodes",
          "-keyout",
          join(dir, "collision.key"),
          "-out",
          join(dir, "collision.crt"),
          "-days",
          "1",
          "-subj",
          "/CN=fixture",
          "-addext",
          `subjectAltName=DNS:pv-${"e".repeat(32)}.${base}`,
        ],
        { stdio: "ignore" },
      );
      fs.writeFileSync(
        join(dir, "selected", `${custom.id}.pem`),
        Buffer.concat([
          fs.readFileSync(join(dir, "collision.crt")),
          fs.readFileSync(join(dir, "collision.key")),
        ]),
        { mode: 0o600 },
      );
      const collision = spawnSync("docker", ["run", "--rm", ...dockerArgs], {
        encoding: "utf8",
      });
      assert.notEqual(collision.status, 0);
      assert.match(collision.stderr, /static pilot ingress preflight failed/);
      fs.writeFileSync(
        join(dir, "selected", `${custom.id}.pem`),
        "unreadable certificate",
        { mode: 0o600 },
      );
      const rejected = spawnSync("docker", ["run", "--rm", ...dockerArgs], {
        encoding: "utf8",
      });
      assert.notEqual(rejected.status, 0);
      assert.match(rejected.stderr, /static pilot ingress preflight failed/);
    } finally {
      if (started) execFileSync("docker", ["stop", name], { stdio: "ignore" });
      await Promise.all(
        servers.map(
          (server) => new Promise((resolve) => server.close(resolve)),
        ),
      );
      if (db?.isInitialized) await db.destroy();
      if (pgStarted) {
        execFileSync("pg_ctl", ["-D", join(dir, "pg"), "stop", "-m", "fast"], {
          stdio: "ignore",
        });
      }
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
