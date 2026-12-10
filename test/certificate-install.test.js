const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { database } = require("../build/database");
const {
  installCustomerCertificate,
  reconcileCertificateInstalls,
} = require("../build/certificate-install");
const {
  confirmSyntheticCertificateOrder,
} = require("../build/certificate-orders");
const { changeDomainStatus } = require("../build/administration");

test("failed replacement restores prior selection and committed readiness", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codomain-cert-install-"));
  const pg = path.join(dir, "pg");
  const root = path.join(dir, "https");
  fs.mkdirSync(pg);
  fs.mkdirSync(root, { mode: 0o700 });
  const run = (...args) =>
    execFileSync("openssl", args, { cwd: dir, stdio: "ignore" });
  let db;
  try {
    execFileSync("initdb", ["-D", pg, "-A", "trust", "--no-locale"], {
      stdio: "ignore",
    });
    execFileSync(
      "pg_ctl",
      [
        "-D",
        pg,
        "-o",
        "-p 25617 -h 127.0.0.1",
        "-l",
        path.join(dir, "pg.log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    process.env.DATABASE_URL = "postgres://localhost:25617/postgres";
    db = database();
    await db.initialize();
    await db.runMigrations();
    const [account] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at,custom_domain_entitled) VALUES ('cert@example.test','hash','127.0.0.1',now(),true) RETURNING id",
    );
    await db.query(
      "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ('cert-session',$1,now()+interval '1 hour')",
      [account.id],
    );
    const [site] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
      [account.id],
    );
    const [domain] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state,verified_at) VALUES ($1,$2,'shop.example.test','custom_domain','Pending',now()) RETURNING id",
      [account.id, site.id],
    );
    run(
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      "ca.key",
      "-out",
      "ca.pem",
      "-days",
      "2",
      "-subj",
      "/CN=Fixture CA",
      "-addext",
      "basicConstraints=critical,CA:TRUE",
    );
    run(
      "req",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      "leaf.key",
      "-out",
      "leaf.csr",
      "-subj",
      "/CN=shop.example.test",
    );
    fs.writeFileSync(
      path.join(dir, "extensions"),
      "subjectAltName=DNS:shop.example.test\nextendedKeyUsage=serverAuth\n",
    );
    run(
      "x509",
      "-req",
      "-in",
      "leaf.csr",
      "-CA",
      "ca.pem",
      "-CAkey",
      "ca.key",
      "-CAcreateserial",
      "-out",
      "leaf.pem",
      "-days",
      "1",
      "-extfile",
      "extensions",
    );
    const input = {
      certificate: fs.readFileSync(path.join(dir, "leaf.pem"), "utf8"),
      privateKey: fs.readFileSync(path.join(dir, "leaf.key"), "utf8"),
    };
    const auth = { kind: "dashboard", sessionHash: "cert-session" };
    let fail = false;
    const ingress = {
      async reload() {
        if (fail) {
          fail = false;
          throw new Error("fixture reload failure");
        }
      },
      async verify() {},
    };
    await installCustomerCertificate(
      db,
      auth,
      String(domain.id),
      input,
      root,
      ingress,
      path.join(dir, "ca.pem"),
    );
    const [before] = await db.query(
      "SELECT * FROM custom_certificates WHERE domain_id=$1",
      [domain.id],
    );
    const beforeBundle = fs.readFileSync(
      path.join(root, "selected", `${domain.id}.pem`),
    );
    fail = true;
    await assert.rejects(
      installCustomerCertificate(
        db,
        auth,
        String(domain.id),
        input,
        root,
        ingress,
        path.join(dir, "ca.pem"),
      ),
    );
    const [after] = await db.query(
      "SELECT * FROM custom_certificates WHERE domain_id=$1",
      [domain.id],
    );
    assert.equal(after.storage_key, before.storage_key);
    assert.deepEqual(
      fs.readFileSync(path.join(root, "selected", `${domain.id}.pem`)),
      beforeBundle,
    );
    assert.equal(
      (await db.query("SELECT * FROM certificate_install_operations")).length,
      0,
    );
    await reconcileCertificateInstalls(db, root, ingress);
    const orderInput = {
      domainId: String(domain.id),
      requestKey: "a".repeat(32),
      confirmed: true,
      product: "basic_ssl",
      priceMinor: 1000,
      currency: "USD",
    };
    const options = {
      root,
      caFile: path.join(dir, "ca.pem"),
      caKeyFile: path.join(dir, "ca.key"),
      ingress,
    };
    const first = await confirmSyntheticCertificateOrder(
      db,
      auth,
      orderInput,
      options,
    );
    const second = await confirmSyntheticCertificateOrder(
      db,
      auth,
      orderInput,
      options,
    );
    assert.deepEqual(second, first);
    assert.equal(first.state, "Complete");
    assert.equal(
      (await db.query("SELECT * FROM certificate_orders")).length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "SELECT source FROM custom_certificates WHERE domain_id=$1",
          [domain.id],
        )
      )[0].source,
      "synthetic_purchase",
    );
    await assert.rejects(
      confirmSyntheticCertificateOrder(
        db,
        auth,
        { ...orderInput, priceMinor: 1001 },
        options,
      ),
    );
    await changeDomainStatus(db, auth, String(domain.id), "Removed");
    assert.equal(
      (await db.query("SELECT * FROM certificate_retirements")).length,
      1,
    );
    fail = true;
    await assert.rejects(reconcileCertificateInstalls(db, root, ingress));
    assert.equal(
      (await db.query("SELECT * FROM certificate_retirements")).length,
      1,
    );
    assert.equal(
      (
        await db.query("SELECT * FROM custom_certificates WHERE domain_id=$1", [
          domain.id,
        ])
      ).length,
      1,
    );
    await reconcileCertificateInstalls(db, root, ingress);
    assert.equal(
      (await db.query("SELECT * FROM certificate_retirements")).length,
      0,
    );
    assert.equal(
      (
        await db.query("SELECT * FROM custom_certificates WHERE domain_id=$1", [
          domain.id,
        ])
      ).length,
      0,
    );
    assert.equal(
      fs.existsSync(path.join(root, "selected", `${domain.id}.pem`)),
      false,
    );
    await assert.rejects(
      confirmSyntheticCertificateOrder(
        db,
        auth,
        { ...orderInput, confirmed: false },
        options,
      ),
    );
  } finally {
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", pg, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
