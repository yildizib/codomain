const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, fork } = require("node:child_process");
const { createHash, randomBytes, X509Certificate } = require("node:crypto");
const { once } = require("node:events");
const { mkdtempSync, mkdirSync, readFileSync, rmSync } = require("node:fs");
const http = require("node:http");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const tls = require("node:tls");
const { setTimeout: delay } = require("node:timers/promises");
const { database } = require("../build/database");
const {
  certificateBundlePath,
  selectCertificateBundle,
  storeCertificateBundle,
} = require("../build/certificate-storage");

const host = "127.0.0.1";
const hostname = "shop.example.test";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function waitFor(description, find) {
  const deadline = performance.now() + 12000;
  do {
    const value = find();
    if (value) return value;
    await delay(25);
  } while (performance.now() < deadline);
  assert.fail(`Timed out waiting for ${description}`);
}

function certificate(root, name) {
  const certFile = join(root, `${name}.pem`);
  const keyFile = join(root, `${name}.key`);
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      keyFile,
      "-out",
      certFile,
      "-days",
      "2",
      "-subj",
      `/CN=${hostname}`,
      "-addext",
      `subjectAltName=DNS:${hostname}`,
    ],
    { stdio: "ignore" },
  );
  const cert = readFileSync(certFile, "utf8");
  const key = readFileSync(keyFile, "utf8");
  const x509 = new X509Certificate(cert);
  return {
    cert,
    key,
    certFile,
    fingerprint: sha256(x509.raw),
    notBefore: new Date(x509.validFrom),
    notAfter: new Date(x509.validTo),
  };
}

async function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "cdweb-"));
  const pg = join(root, "pg");
  const httpsRoot = join(root, "https");
  const adminSocket = join(root, "admin");
  const databaseUrl = `postgresql://postgres@localhost/postgres?host=${encodeURIComponent(root)}&port=5432`;
  const db = database().setOptions({ url: databaseUrl });
  const processes = [];
  let pgStarted = false;
  let admin;
  let ingress;
  t.after(async () => {
    for (const { child } of processes) child.kill("SIGKILL");
    await Promise.all(processes.map(({ closed }) => closed));
    if (admin?.listening) await new Promise((resolve) => admin.close(resolve));
    if (ingress?.listening)
      await new Promise((resolve) => ingress.close(resolve));
    if (db.isInitialized) await db.destroy();
    if (pgStarted)
      execFileSync("pg_ctl", ["-D", pg, "stop", "-m", "immediate"]);
    rmSync(root, { recursive: true, force: true });
  });
  mkdirSync(httpsRoot, { mode: 0o700 });
  execFileSync("initdb", [
    "-D",
    pg,
    "-A",
    "trust",
    "-U",
    "postgres",
    "--no-locale",
  ]);
  execFileSync("pg_ctl", [
    "-D",
    pg,
    "-o",
    `-h '' -k '${root}' -p 5432`,
    "-l",
    join(pg, "log"),
    "start",
  ]);
  pgStarted = true;
  await db.initialize();
  await db.runMigrations({ transaction: "all" });
  const [account] = await db.query(
    "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('web-drain@example.test','unused','192.0.2.1',now()) RETURNING id",
  );
  const [site] = await db.query(
    "INSERT INTO sites(account_id,name) VALUES ($1,'fixture') RETURNING id",
    [account.id],
  );
  const [{ id }] = await db.query(
    "INSERT INTO domains(account_id,site_id,hostname,source,state,verified_at) VALUES ($1,$2,$3,'custom_domain','Pending',now()) RETURNING id::text",
    [account.id, site.id, hostname],
  );
  const committed = certificate(root, "committed");
  const staged = certificate(root, "staged");
  const committedKey = await storeCertificateBundle(
    httpsRoot,
    committed.cert,
    committed.key,
  );
  const stagedKey = await storeCertificateBundle(
    httpsRoot,
    staged.cert,
    staged.key,
  );
  const selected = join(httpsRoot, "selected", `${id}.pem`);
  await db.query(
    "INSERT INTO custom_certificates(domain_id,source,storage_key,fingerprint,not_before,not_after,state) VALUES ($1,'customer',$2,$3,$4,$5,'Ready')",
    [
      id,
      committedKey,
      committed.fingerprint,
      committed.notBefore,
      committed.notAfter,
    ],
  );

  const handshakes = [];
  ingress = tls.createServer(
    { cert: staged.cert, key: staged.key },
    (socket) => {
      handshakes.push(sha256(socket.getCertificate().raw));
      socket.end();
    },
  );
  ingress.listen(0, host);
  await once(ingress, "listening");
  const config = '{"fixture":true}';
  const reloads = [];
  admin = http.createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/config/") {
      res.end(config);
    } else if (req.method === "POST" && req.url === "/load") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      reloads.push({
        body: Buffer.concat(chunks).toString(),
        force: req.headers["cache-control"],
        finish(ok) {
          if (ok) {
            const bundle = readFileSync(selected);
            ingress.setSecureContext({ cert: bundle, key: bundle });
          }
          res.writeHead(ok ? 200 : 503).end();
        },
      });
    } else res.writeHead(404).end();
  });
  admin.listen(adminSocket);
  await once(admin, "listening");

  return {
    committed,
    db,
    databaseUrl,
    accountId: account.id,
    handshakes,
    reloads,
    async stage() {
      await db.query(
        "INSERT INTO certificate_install_operations(domain_id,previous_storage_key,storage_key,source,fingerprint,not_before,not_after,state) VALUES ($1,$2,$3,'customer',$4,$5,$6,'Staged')",
        [
          id,
          committedKey,
          stagedKey,
          staged.fingerprint,
          staged.notBefore,
          staged.notAfter,
        ],
      );
      await selectCertificateBundle(httpsRoot, id, stagedKey);
    },
    async expectDatabase(pending) {
      assert.deepEqual(
        await db.query(
          "SELECT storage_key,fingerprint,state FROM custom_certificates WHERE domain_id=$1",
          [id],
        ),
        [
          {
            storage_key: committedKey,
            fingerprint: committed.fingerprint,
            state: "Ready",
          },
        ],
      );
      assert.deepEqual(
        await db.query(
          "SELECT previous_storage_key,storage_key,state FROM certificate_install_operations WHERE domain_id=$1",
          [id],
        ),
        pending
          ? [
              {
                previous_storage_key: committedKey,
                storage_key: stagedKey,
                state: "Staged",
              },
            ]
          : [],
      );
    },
    async expectLockHeld(held) {
      const [{ acquired }] = await db.query(
        "SELECT pg_try_advisory_xact_lock(15016001) AS acquired",
      );
      assert.equal(acquired, !held);
    },
    expectDisk(key) {
      const generation = key === "staged" ? stagedKey : committedKey;
      assert.equal(
        sha256(readFileSync(selected)),
        sha256(readFileSync(certificateBundlePath(httpsRoot, generation))),
      );
    },
    async reload(index) {
      const request = await waitFor(
        `Caddy reload #${index + 1}`,
        () => reloads[index],
      );
      assert.equal(request.body, config);
      assert.equal(request.force, "must-revalidate");
      return request.finish;
    },
    startWeb(enabled = true, observeDashboard = false) {
      const observers = ["observe-web-https-drain.js"];
      if (observeDashboard) observers.push("observe-web-dashboard-drain.js");
      const child = fork("build/main.js", [], {
        execArgv: observers.flatMap((file) => [
          "--require",
          join(__dirname, "fixtures", file),
        ]),
        env: {
          DATABASE_URL: databaseUrl,
          PATH: process.env.PATH,
          PUBLIC_ORIGIN: "https://service.example.com",
          POLICY_TERMS_VERSION: "1",
          POLICY_TERMS_TEXT: "Fixture",
          POLICY_RULES_VERSION: "1",
          POLICY_RULES_TEXT: "Fixture",
          POLICY_DISCLAIMERS_VERSION: "1",
          POLICY_DISCLAIMERS_TEXT: "Fixture",
          TRUSTED_PROXY_IP: host,
          SMTP_HOST: host,
          SMTP_PORT: "1",
          SMTP_FROM: "test@example.test",
          HTTPS_ROOT: enabled ? httpsRoot : "",
          CADDY_ADMIN_SOCKET: adminSocket,
          CADDY_INGRESS_ADDRESS: host,
          CERTIFICATE_TEST_CA: committed.certFile,
          FIXTURE_INGRESS_PORT: String(ingress.address().port),
          SERVICE_HOST: "service.example.com",
          PLATFORM_BASE_DOMAIN: "sites.example.net",
          PREVIEW_BASE_DOMAIN: "preview.example.org",
          CONTENT_ROOT: root,
          LISTEN_HOST: host,
          TLS_PERMISSION_HOST: host,
          PREVIEW_LISTEN_HOST: host,
          LIVE_LISTEN_HOST: host,
          PORT: "0",
          TLS_PERMISSION_PORT: "0",
          PREVIEW_PORT: "0",
          LIVE_PORT: "0",
          NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE,
        },
        silent: true,
      });
      const messages = [];
      let stderr = "";
      child.on("message", (message) => messages.push(message));
      child.stderr.setEncoding("utf8").on("data", (text) => (stderr += text));
      child.stdout.resume();
      const closed = once(child, "close");
      processes.push({ child, closed });
      const events = (event) =>
        messages.filter((message) => message.event === event);
      const event = (name, index = 0) =>
        waitFor(name, () => events(name)[index]);
      return {
        messages,
        events,
        event,
        send: (message) => child.send(message),
        async stop() {
          assert.ok(child.kill("SIGTERM"));
          await event("signal");
        },
        async expectExit(code) {
          assert.deepEqual(await closed, [code, null], stderr);
          assert.equal(events("database-close").length, 1);
          assert.ok(
            messages.findLastIndex(({ event }) => event === "settled") <
              messages.findIndex(({ event }) => event === "database-close"),
            "Web closed the database before reconciliation settled",
          );
          return stderr;
        },
      };
    },
  };
}

function probe(port) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { host, port, path: "/health", agent: false },
      (res) => {
        res.resume();
        res.once("end", () => resolve(res.statusCode));
      },
    );
    req.setTimeout(2000, () =>
      req.destroy(new Error("Listener probe timed out")),
    );
    req.once("error", reject);
  });
}

test(
  "Web drains the admitted HTTPS reload and keeps its dependencies open",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    await f.stage();
    const web = f.startWeb();
    const finish = await f.reload(0);
    await web.stop();
    assert.equal(web.events("database-close").length, 0);
    const listeners = web.events("listen");
    assert.equal(listeners.length, 4);
    assert.ok(
      (await Promise.all(listeners.map(({ port }) => probe(port)))).includes(
        200,
      ),
    );
    await f.expectLockHeld(true);
    await f.expectDatabase(true);
    f.expectDisk("committed");
    finish(true);
    assert.equal((await web.event("settled")).ok, true);
    await web.expectExit(0);
    assert.equal(web.events("pass").length, 1);
    assert.equal(f.reloads.length, 1);
    assert.deepEqual(f.handshakes, [f.committed.fingerprint]);
    await f.expectLockHeld(false);
    await f.expectDatabase(false);
    f.expectDisk("committed");
  },
);

test(
  "a reload failure during shutdown exits nonzero and retries after restart",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    await f.stage();
    const web = f.startWeb();
    const fail = await f.reload(0);
    await web.stop();
    fail(false);
    assert.equal((await web.event("settled")).ok, false);
    const stderr = await web.expectExit(1);
    assert.match(stderr, /HTTPS reconciliation failed during shutdown/);
    assert.equal(web.events("pass").length, 1);
    assert.deepEqual(f.handshakes, []);
    await f.expectDatabase(true);
    f.expectDisk("committed");

    const restarted = f.startWeb();
    const recover = await f.reload(1);
    recover(true);
    assert.equal((await restarted.event("settled")).ok, true);
    await restarted.stop();
    await restarted.expectExit(0);
    assert.equal(restarted.events("pass").length, 1);
    assert.deepEqual(f.handshakes, [f.committed.fingerprint]);
    await f.expectDatabase(false);
    f.expectDisk("committed");
  },
);

test(
  "running Web retries failed reloads, and idle or disabled Web starts no final pass",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    await f.stage();
    const web = f.startWeb();
    const fail = await f.reload(0);
    fail(false);
    assert.equal((await web.event("settled")).ok, false);
    await f.expectDatabase(true);
    const retry = await f.reload(1);
    retry(true);
    assert.equal((await web.event("settled", 1)).ok, true);
    await f.expectDatabase(false);

    await f.stage();
    await web.stop();
    await web.expectExit(0);
    assert.equal(web.events("pass").length, 2);
    await f.expectDatabase(true);
    f.expectDisk("staged");

    const disabled = f.startWeb(false);
    await disabled.event("listen", 3);
    await disabled.stop();
    await disabled.expectExit(0);
    assert.equal(disabled.events("pass").length, 0);
    assert.equal(f.reloads.length, 2);
    await f.expectDatabase(true);
    f.expectDisk("staged");
  },
);

function dashboardRequest(port, path, { body, cookie } = {}) {
  const req = http.request({
    host,
    port,
    path,
    agent: false,
    method: body === undefined ? "GET" : "POST",
    headers:
      body === undefined
        ? {}
        : {
            cookie,
            origin: "https://service.example.com",
            "content-type": "application/x-www-form-urlencoded",
            "content-length": Buffer.byteLength(body),
          },
  });
  req.setTimeout(4000, () => req.destroy(new Error("Dashboard timed out")));
  const response = new Promise((resolve, reject) => {
    req.once("error", reject);
    req.once("response", (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (text += chunk));
      res.once("end", () => resolve({ status: res.statusCode, text }));
      res.once("error", reject);
    });
  });
  req.end(body);
  return { req, response };
}

test(
  "Web gates dashboard requests on SIGTERM and drains a disconnected allocation",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t);
    const session = randomBytes(32).toString("hex");
    await f.db.query(
      "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '10 minutes')",
      [sha256(session), f.accountId],
    );
    const verification = randomBytes(32).toString("hex");
    const [{ id: verificationAccountId }] = await f.db.query(
      `INSERT INTO accounts(email,password_hash,registration_ip,verification_hash,verification_expires_at,verification_recipient)
       VALUES ('web-verify@example.test','unused','192.0.2.1',$1,now()+interval '10 minutes','web-verify@example.test') RETURNING id`,
      [sha256(verification)],
    );
    await f.stage();
    const web = f.startWeb(true, true);
    const { port } = await web.event("listen", 3);
    const allocate = (label) =>
      dashboardRequest(port, "/subdomains/allocate", {
        body: `label=${label}`,
        cookie: `__Host-session=${session}`,
      });
    const connected = await allocate("connected").response;
    assert.equal(connected.status, 201);
    assert.match(connected.text, /Allocated connected\.sites\.example\.net/);

    const finishReload = await f.reload(0);
    web.send("hold-dashboard-transaction");
    await web.event("dashboard-gate-armed");
    const disconnected = allocate("disconnected");
    const aborted = assert.rejects(disconnected.response, {
      code: "ECONNRESET",
    });
    await web.event("dashboard-before-checkout");
    disconnected.req.destroy();
    await aborted;
    await web.event("dashboard-disconnected");

    await web.stop();
    const latePost = await allocate("late").response;
    assert.equal(latePost.status, 503);
    const lateGet = await dashboardRequest(
      port,
      `/verify?token=${verification}`,
    ).response;
    assert.equal(lateGet.status, 503);
    assert.equal(web.events("dashboard-transaction").length, 1);
    assert.equal(web.events("settled").length, 0);

    finishReload(true);
    assert.equal((await web.event("settled")).ok, true);
    assert.equal(await probe(port), 200);
    assert.equal(web.events("settings-close").length, 0);
    assert.equal(web.events("database-close").length, 0);
    const platformDomains = (db) =>
      db.query(
        "SELECT id,hostname,state FROM domains WHERE account_id=$1 AND source='platform' ORDER BY id",
        [f.accountId],
      );
    assert.deepEqual(
      (await platformDomains(f.db)).map(({ hostname }) => hostname),
      ["connected.sites.example.net"],
    );

    web.send("release-dashboard-transaction");
    await web.expectExit(0);
    const events = web.messages.map(({ event }) => event);
    assert.equal(web.events("pass").length, 1);
    assert.equal(web.events("dashboard-transaction-settled").length, 2);
    assert.equal(web.events("dashboard-form-read").length, 2);
    assert.equal(web.events("settings-close").length, 1);
    assert.ok(
      events.lastIndexOf("dashboard-transaction-settled") <
        events.lastIndexOf("dashboard-form-read"),
    );
    assert.ok(
      events.lastIndexOf("dashboard-form-read") <
        events.indexOf("settings-close"),
    );
    assert.ok(
      events.indexOf("settings-close") < events.indexOf("database-close"),
    );

    const readback = database().setOptions({ url: f.databaseUrl });
    await readback.initialize();
    try {
      const domains = await platformDomains(readback);
      assert.deepEqual(
        domains.map(({ hostname, state }) => [hostname, state]),
        [
          ["connected.sites.example.net", "Active"],
          ["disconnected.sites.example.net", "Active"],
        ],
      );
      assert.deepEqual(
        await readback.query(
          "SELECT previous_state,new_state,actor,source FROM domain_history WHERE domain_id=$1",
          [domains[1].id],
        ),
        [
          {
            previous_state: null,
            new_state: "Active",
            actor: "customer",
            source: "dashboard",
          },
        ],
      );
      assert.deepEqual(
        await readback.query("SELECT verified_at FROM accounts WHERE id=$1", [
          verificationAccountId,
        ]),
        [{ verified_at: null }],
      );
      assert.deepEqual(
        await readback.query(
          "SELECT id FROM account_history WHERE account_id=$1",
          [verificationAccountId],
        ),
        [],
      );
    } finally {
      await readback.destroy();
    }
  },
);
