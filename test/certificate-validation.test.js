const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { validateCertificate } = require("../build/certificate-validation");

test("validates trusted single-name server certificate and rejects unsafe inputs", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codomain-cert-test-"));
  try {
    const run = (...args) =>
      execFileSync("openssl", args, { cwd: dir, stdio: "ignore" });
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
      hostname: "shop.example.test",
      certificate: fs.readFileSync(path.join(dir, "leaf.pem"), "utf8"),
      privateKey: fs.readFileSync(path.join(dir, "leaf.key"), "utf8"),
    };
    const verify = (value) =>
      validateCertificate(value, path.join(dir, "ca.pem"));
    const result = await verify(input);
    assert.match(result.fingerprint, /^[a-f0-9]{64}$/);
    await assert.rejects(verify({ ...input, hostname: "other.example.test" }));
    await assert.rejects(
      verify({
        ...input,
        privateKey: fs.readFileSync(path.join(dir, "ca.key"), "utf8"),
      }),
    );
    await assert.rejects(validateCertificate(input));
    await assert.rejects(
      verify({
        ...input,
        certificate: `${input.certificate}\nnot pem`,
      }),
    );
    fs.writeFileSync(
      path.join(dir, "extensions"),
      "subjectAltName=DNS:shop.example.test,DNS:other.example.test\nextendedKeyUsage=serverAuth\n",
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
      "multi.pem",
      "-days",
      "1",
      "-extfile",
      "extensions",
    );
    await assert.rejects(
      verify({
        ...input,
        certificate: fs.readFileSync(path.join(dir, "multi.pem"), "utf8"),
      }),
    );
    fs.writeFileSync(
      path.join(dir, "extensions"),
      "subjectAltName=DNS:*.example.test\nextendedKeyUsage=serverAuth\n",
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
      "wildcard.pem",
      "-days",
      "1",
      "-extfile",
      "extensions",
    );
    await assert.rejects(
      verify({
        ...input,
        certificate: fs.readFileSync(path.join(dir, "wildcard.pem"), "utf8"),
      }),
    );
    fs.writeFileSync(
      path.join(dir, "extensions"),
      "subjectAltName=DNS:shop.example.test\nextendedKeyUsage=clientAuth\n",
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
      "client.pem",
      "-days",
      "1",
      "-extfile",
      "extensions",
    );
    await assert.rejects(
      verify({
        ...input,
        certificate: fs.readFileSync(path.join(dir, "client.pem"), "utf8"),
      }),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
