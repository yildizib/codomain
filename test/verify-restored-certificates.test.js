const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { X509Certificate } = require("node:crypto");
const {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  chmodSync,
  symlinkSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const tls = require("node:tls");
const {
  verifyRestoredCertificates,
  verifyRestoredTls,
} = require("../build/verify-restored-certificates");

test("restored custom certificate material and trusted SNI must agree", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cert-restore-"));
  const root = join(dir, "custom");
  const keyId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  let server;
  try {
    mkdirSync(root, { mode: 0o700 });
    mkdirSync(join(root, "generations"), { mode: 0o700 });
    mkdirSync(join(root, "selected"), { mode: 0o700 });
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        join(dir, "key.pem"),
        "-out",
        join(dir, "cert.pem"),
        "-days",
        "2",
        "-subj",
        "/CN=shop.example.test",
        "-addext",
        "subjectAltName=DNS:shop.example.test",
      ],
      { stdio: "ignore" },
    );
    const certPem = readFileSync(join(dir, "cert.pem"));
    const keyPem = readFileSync(join(dir, "key.pem"));
    const cert = new X509Certificate(certPem);
    const bundle = Buffer.concat([certPem, keyPem]);
    const gen = join(root, "generations", `${keyId}.pem`);
    const selected = join(root, "selected", "1.pem");
    writeFileSync(gen, bundle, { mode: 0o600 });
    writeFileSync(selected, bundle, { mode: 0o600 });
    const row = {
      domain_id: "1",
      hostname: "shop.example.test",
      storage_key: keyId,
      fingerprint: cert.fingerprint256.replace(/:/g, "").toLowerCase(),
      not_before: new Date(cert.validFrom),
      not_after: new Date(cert.validTo),
      domain_state: "Active",
    };
    let staged = false;
    let retired = false;
    let orders = [];
    const db = {
      query: async (sql) =>
        sql.includes("certificate_install_operations")
          ? staged
            ? [{}]
            : []
          : sql.includes("certificate_retirements")
            ? retired
              ? [{}]
              : []
            : sql.includes("certificate_orders")
              ? orders
              : [row],
    };
    assert.equal((await verifyRestoredCertificates(db, root)).length, 1);
    retired = true;
    await assert.rejects(verifyRestoredCertificates(db, root), /retirement/);
    retired = false;
    server = tls.createServer({ key: keyPem, cert: certPem });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    await verifyRestoredTls([row], "127.0.0.1", server.address().port, certPem);
    await assert.rejects(
      verifyRestoredTls(
        [{ ...row, fingerprint: "0".repeat(64) }],
        "127.0.0.1",
        server.address().port,
        certPem,
      ),
    );
    await assert.rejects(
      verifyRestoredTls(
        [{ ...row, hostname: "wrong.example.test" }],
        "127.0.0.1",
        server.address().port,
        certPem,
      ),
    );
    const orderId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const oldId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const orderDir = join(root, "orders");
    mkdirSync(orderDir, { mode: 0o700 });
    const orderKey = join(orderDir, `${orderId}.key`),
      orderCert = join(orderDir, `${orderId}.pem`);
    const generation = join(root, "generations", `${oldId}.pem`);
    const order = {
      id: orderId,
      hostname: row.hostname,
      state: "Queued",
      storage_key: null,
    };
    orders = [order];
    await verifyRestoredCertificates(db, root);
    order.state = "Dispatched";
    await assert.rejects(
      verifyRestoredCertificates(db, root),
      /Missing order key/,
    );
    writeFileSync(orderKey, keyPem, { mode: 0o600 });
    await verifyRestoredCertificates(db, root);
    writeFileSync(orderCert, certPem, { mode: 0o600 });
    await verifyRestoredCertificates(db, root);
    order.state = "Queued";
    await assert.rejects(
      verifyRestoredCertificates(db, root),
      /Invalid order material state/,
    );
    order.state = "Dispatched";
    order.storage_key = oldId;
    await assert.rejects(
      verifyRestoredCertificates(db, root),
      /Invalid order material state/,
    );
    order.storage_key = null;
    order.state = "Complete";
    order.storage_key = oldId;
    await assert.rejects(verifyRestoredCertificates(db, root));
    const generationBytes = Buffer.from(
      `${certPem.toString().trim()}\n${keyPem.toString().trim()}\n`,
    );
    writeFileSync(generation, generationBytes, { mode: 0o600 });
    await verifyRestoredCertificates(db, root);
    writeFileSync(generation, "broken");
    await assert.rejects(
      verifyRestoredCertificates(db, root),
      /Order generation mismatch/,
    );
    writeFileSync(generation, generationBytes);
    writeFileSync(orderCert, "bad");
    await assert.rejects(verifyRestoredCertificates(db, root));
    orders = [];
    staged = true;
    await assert.rejects(verifyRestoredCertificates(db, root), /Unresolved/);
    staged = false;
    row.domain_state = "Removed";
    await assert.rejects(verifyRestoredCertificates(db, root));
    row.domain_state = "Active";
    row.fingerprint = "0".repeat(64);
    await assert.rejects(verifyRestoredCertificates(db, root));
    row.fingerprint = cert.fingerprint256.replace(/:/g, "").toLowerCase();
    writeFileSync(selected, "corrupt");
    await assert.rejects(verifyRestoredCertificates(db, root));
    writeFileSync(selected, bundle);
    chmodSync(selected, 0o644);
    await assert.rejects(verifyRestoredCertificates(db, root));
    chmodSync(selected, 0o600);
    rmSync(selected);
    await assert.rejects(verifyRestoredCertificates(db, root));
    symlinkSync(gen, selected);
    await assert.rejects(verifyRestoredCertificates(db, root));
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});
