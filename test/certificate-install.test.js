const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { X509Certificate } = require("node:crypto");
const { database } = require("../build/database");
const {
  installCustomerCertificate,
  reconcileCertificateInstalls,
} = require("../build/certificate-install");
const {
  confirmSyntheticCertificateOrder,
} = require("../build/certificate-orders");
const { changeDomainStatus } = require("../build/administration");
const {
  storeCertificateBundle,
  selectCertificateBundle,
} = require("../build/certificate-storage");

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
    fs.writeFileSync(path.join(dir, "index.txt"), "");
    fs.writeFileSync(path.join(dir, "serial"), "01\n");
    fs.writeFileSync(
      path.join(dir, "ca.cnf"),
      `[ca]\ndefault_ca=local\n[local]\ndatabase=index.txt\nnew_certs_dir=.\ncertificate=ca.pem\nprivate_key=ca.key\nserial=serial\ndefault_md=sha256\npolicy=policy\nx509_extensions=extensions\n[policy]\ncommonName=supplied\n[extensions]\nsubjectAltName=DNS:shop.example.test\nextendedKeyUsage=serverAuth\n`,
    );
    run(
      "ca",
      "-batch",
      "-config",
      "ca.cnf",
      "-startdate",
      "20200101000000Z",
      "-enddate",
      "20210101000000Z",
      "-notext",
      "-in",
      "leaf.csr",
      "-out",
      "expired.pem",
    );
    const expiredPem = fs.readFileSync(path.join(dir, "expired.pem"), "utf8");
    const expired = new X509Certificate(expiredPem);
    const expiredFingerprint = expired.fingerprint256
      .replace(/:/g, "")
      .toLowerCase();
    const expiredKey = await storeCertificateBundle(
      root,
      expiredPem,
      input.privateKey,
    );
    await selectCertificateBundle(root, String(domain.id), expiredKey);
    await db.query(
      "UPDATE custom_certificates SET storage_key=$2,fingerprint=$3,not_before=$4,not_after=$5 WHERE domain_id=$1",
      [
        domain.id,
        expiredKey,
        expiredFingerprint,
        new Date(expired.validFrom),
        new Date(expired.validTo),
      ],
    );
    await db.query(
      "INSERT INTO certificate_install_operations(domain_id,previous_storage_key,storage_key,source,fingerprint,not_before,not_after,state) VALUES ($1,$2,$3,'customer',$4,now()-interval '1 day',now()+interval '1 day','Staged')",
      [domain.id, expiredKey, before.storage_key, before.fingerprint],
    );
    await selectCertificateBundle(root, String(domain.id), before.storage_key);
    const [retiring] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state,verified_at) VALUES ($1,$2,'retiring.example.test','custom_domain','Pending',now()) RETURNING id",
      [account.id, site.id],
    );
    const retirementKey = await storeCertificateBundle(
      root,
      input.certificate,
      input.privateKey,
    );
    await selectCertificateBundle(root, String(retiring.id), retirementKey);
    await db.query(
      "INSERT INTO custom_certificates(domain_id,source,storage_key,fingerprint,not_before,not_after,state) VALUES ($1,'customer',$2,$3,now()-interval '1 day',now()+interval '1 day','Ready')",
      [retiring.id, retirementKey, before.fingerprint],
    );
    await changeDomainStatus(db, auth, String(retiring.id), "Removed");
    ingress.verify = async (_hostname, fingerprint) => {
      if (fingerprint === expiredFingerprint)
        throw new Error("expired certificate rejected");
    };
    fail = true;
    await assert.rejects(reconcileCertificateInstalls(db, root, ingress));
    assert.equal(
      (
        await db.query(
          "SELECT * FROM certificate_retirements WHERE domain_id=$1",
          [retiring.id],
        )
      ).length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "SELECT * FROM certificate_install_operations WHERE domain_id=$1",
          [domain.id],
        )
      ).length,
      1,
    );
    await reconcileCertificateInstalls(db, root, ingress);
    assert.equal(
      (
        await db.query(
          "SELECT * FROM certificate_install_operations WHERE domain_id=$1",
          [domain.id],
        )
      ).length,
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
    assert.equal(
      fs.existsSync(path.join(root, "generations", `${expiredKey}.pem`)),
      true,
    );
    await installCustomerCertificate(
      db,
      auth,
      String(domain.id),
      input,
      root,
      ingress,
      path.join(dir, "ca.pem"),
    );
    assert.equal(
      (
        await db.query(
          "SELECT state FROM custom_certificates WHERE domain_id=$1",
          [domain.id],
        )
      )[0].state,
      "Ready",
    );
    await selectCertificateBundle(root, String(domain.id), expiredKey);
    await db.query(
      "UPDATE custom_certificates SET storage_key=$2,fingerprint=$3,not_before=$4,not_after=$5 WHERE domain_id=$1",
      [
        domain.id,
        expiredKey,
        expiredFingerprint,
        new Date(expired.validFrom),
        new Date(expired.validTo),
      ],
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
    assert.equal(
      (
        await db.query("SELECT * FROM custom_certificates WHERE domain_id=$1", [
          domain.id,
        ])
      ).length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "SELECT * FROM certificate_install_operations WHERE domain_id=$1",
          [domain.id],
        )
      ).length,
      0,
    );
    await installCustomerCertificate(
      db,
      auth,
      String(domain.id),
      input,
      root,
      ingress,
      path.join(dir, "ca.pem"),
    );
    assert.equal(
      (
        await db.query(
          "SELECT state FROM custom_certificates WHERE domain_id=$1",
          [domain.id],
        )
      )[0].state,
      "Ready",
    );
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
