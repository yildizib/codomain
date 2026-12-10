const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { readFileSync, mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const http = require("node:http");
const https = require("node:https");
const { database } = require("../build/database");
const {
  requestPublication,
  decidePublication,
  applyPublication,
  offlinePublication,
} = require("../build/publication");
const {
  verifyRestoredCertificates,
  verifyRestoredTls,
} = require("../build/verify-restored-certificates");

test(
  "dashboard certificate paths publish and roll back two trusted HTTPS hosts",
  { skip: process.env.F016_INTEGRATION !== "1" },
  async () => {
    const db = database();
    await db.initialize();
    const root = process.env.F016_FIXTURE_DIR;
    const rawSession = randomBytes(32).toString("hex");
    const sessionHash = createHash("sha256").update(rawSession).digest("hex");
    const ca = readFileSync(join(root, "ca.pem"));
    const web = new URL(process.env.F016_WEB_URL);
    const post = (pathname, values) =>
      new Promise((resolve, reject) => {
        const body = new URLSearchParams(values).toString();
        const req = http.request(
          {
            hostname: web.hostname,
            port: web.port,
            path: pathname,
            method: "POST",
            headers: {
              origin: process.env.PUBLIC_ORIGIN,
              cookie: `__Host-session=${rawSession}`,
              "content-type": "application/x-www-form-urlencoded",
              "content-length": Buffer.byteLength(body),
            },
          },
          (res) => {
            let text = "";
            res.on("data", (chunk) => (text += chunk));
            res.on("end", () => resolve({ status: res.statusCode, text }));
          },
        );
        req.on("error", reject);
        req.end(body);
      });
    const getDashboard = (pathname) =>
      new Promise((resolve, reject) => {
        http
          .get(
            {
              hostname: web.hostname,
              port: web.port,
              path: pathname,
              headers: { cookie: `__Host-session=${rawSession}` },
            },
            (res) => {
              let body = "";
              res.on("data", (chunk) => (body += chunk));
              res.on("end", () => resolve({ status: res.statusCode, body }));
            },
          )
          .on("error", reject);
      });
    const fetchHost = (hostname) =>
      new Promise((resolve, reject) => {
        const req = https.request(
          {
            hostname: process.env.F016_CADDY_HOST,
            port: 443,
            servername: hostname,
            ca,
            headers: { host: hostname },
          },
          (res) => {
            let body = "";
            res.on("data", (chunk) => (body += chunk));
            res.on("end", () => resolve({ status: res.statusCode, body }));
          },
        );
        req.on("error", reject);
        req.end();
      });
    try {
      const [account] = await db.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at,custom_domain_entitled) VALUES ('https-fixture@example.test','hash','127.0.0.1',now(),true) RETURNING id",
      );
      const [site] = await db.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'fixture') RETURNING id",
        [account.id],
      );
      await db.query(
        "INSERT INTO sessions(account_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
        [account.id, sessionHash],
      );
      const [credential] = await db.query(
        "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
        [account.id, "b".repeat(64)],
      );
      const auth = { credentialId: credential.id, tokenHash: "b".repeat(64) };
      const [a] = await db.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state,verified_at) VALUES ($1,$2,'a.example.test','custom_domain','Pending',now()) RETURNING id",
        [account.id, site.id],
      );
      const [b] = await db.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state,verified_at) VALUES ($1,$2,'b.example.test','custom_domain','Pending',now()) RETURNING id",
        [account.id, site.id],
      );
      async function artifact(label, contents) {
        const [upload] = await db.query(
          "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,$3,'hash','Accepted') RETURNING id",
          [account.id, site.id, label],
        );
        const [operation] = await db.query(
          "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
          [upload.id],
        );
        const key = randomUUID();
        mkdirSync(join(process.env.CONTENT_ROOT, key), { mode: 0o700 });
        writeFileSync(join(process.env.CONTENT_ROOT, key, "1"), contents);
        await db.query(
          "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,$2,$3::jsonb)",
          [
            operation.id,
            key,
            JSON.stringify([
              {
                path: "index.html",
                fileId: "1",
                size: Buffer.byteLength(contents),
              },
            ]),
          ],
        );
        return operation.id;
      }
      const v1op = await artifact("v1", "version one");
      const v2op = await artifact("v2", "version two");
      async function approve(operation, key, action = "Publish", version) {
        const approval = await requestPublication(
          db,
          auth,
          site.id,
          operation,
          key,
          action,
          version,
        );
        assert.equal(
          await decidePublication(db, sessionHash, approval.id, "Approved"),
          true,
        );
        return approval;
      }
      assert.equal(
        (
          await post("/certificates/customer", {
            domain_id: a.id,
            certificate: readFileSync(join(root, "customer.pem"), "utf8"),
            private_key: readFileSync(join(root, "customer.key"), "utf8"),
          })
        ).status,
        302,
      );
      const first = await approve(v1op, "first");
      const v1 = await applyPublication(db, auth, first.id, site.id, v1op);
      assert.equal((await fetchHost("a.example.test")).body, "version one");
      const stale = await approve(v2op, "stale");
      const order = {
        domain_id: b.id,
        request_key: "c".repeat(32),
        confirmed: "yes",
        product: "basic_ssl",
        price_minor: "1000",
        currency: "USD",
      };
      const purchased = await post("/certificates/synthetic-order", order);
      assert.equal(purchased.status, 201);
      assert.equal(
        (await post("/certificates/synthetic-order", order)).text,
        purchased.text,
      );
      assert.deepEqual(
        await applyPublication(db, auth, stale.id, site.id, v2op),
        { failure: "binding_changed" },
      );
      assert.equal((await fetchHost("a.example.test")).body, "version one");
      const second = await approve(v2op, "second");
      await applyPublication(db, auth, second.id, site.id, v2op);
      assert.equal((await fetchHost("a.example.test")).body, "version two");
      assert.equal((await fetchHost("b.example.test")).body, "version two");
      const dashboard = await getDashboard(`/sites/${site.id}`);
      assert.equal(dashboard.status, 200);
      assert.match(dashboard.body, /certificate Ready/);
      assert.match(dashboard.body, /synthetic_purchase/);
      assert.doesNotMatch(dashboard.body, /BEGIN (?:RSA |EC )?PRIVATE KEY/);
      const rollback = await approve(
        v1op,
        "rollback",
        "Rollback",
        v1.versionId,
      );
      await applyPublication(
        db,
        auth,
        rollback.id,
        site.id,
        v1op,
        "Rollback",
        v1.versionId,
      );
      assert.equal((await fetchHost("a.example.test")).body, "version one");
      assert.equal((await fetchHost("b.example.test")).body, "version one");
      await offlinePublication(db, sessionHash, b.id);
      assert.equal((await fetchHost("b.example.test")).status, 404);
      assert.equal(
        (
          await post("/certificates/customer", {
            domain_id: b.id,
            certificate: readFileSync(join(root, "customer.pem"), "utf8"),
            private_key: readFileSync(join(root, "customer.key"), "utf8"),
          })
        ).status,
        400,
      );
      assert.equal((await fetchHost("a.example.test")).body, "version one");
      const update = await approve(v2op, "offline-update");
      await applyPublication(db, auth, update.id, site.id, v2op);
      assert.equal((await fetchHost("a.example.test")).body, "version two");
      assert.equal((await fetchHost("b.example.test")).status, 404);
      const restored = await verifyRestoredCertificates(
        db,
        "/srv/https/custom",
      );
      assert.equal(restored.length, 2);
      await verifyRestoredTls(restored, process.env.F016_CADDY_HOST, 443, ca);
    } finally {
      await db.destroy();
    }
  },
);
