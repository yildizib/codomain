const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {
  storeCertificateBundle,
  certificateBundlePath,
  selectCertificateBundle,
} = require("../build/certificate-storage");

test("stores private immutable generations and rejects unsafe paths", async () => {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "codomain-certificate-storage-"),
  );
  try {
    const key = await storeCertificateBundle(
      root,
      "certificate",
      "private key",
    );
    const filename = certificateBundlePath(root, key);
    assert.equal(
      await fs.readFile(filename, "utf8"),
      "certificate\nprivate key\n",
    );
    assert.equal((await fs.stat(filename)).mode & 0o777, 0o600);
    assert.equal((await fs.stat(path.dirname(filename))).mode & 0o777, 0o700);
    assert.notEqual(
      await storeCertificateBundle(root, "certificate", "private key"),
      key,
    );
    await selectCertificateBundle(root, "123", key);
    assert.equal(
      await fs.readFile(path.join(root, "selected", "123.pem"), "utf8"),
      "certificate\nprivate key\n",
    );
    await assert.rejects(selectCertificateBundle(root, "123", "bad-key"));
    assert.equal(
      await fs.readFile(path.join(root, "selected", "123.pem"), "utf8"),
      "certificate\nprivate key\n",
    );
    await selectCertificateBundle(root, "123", null);
    await assert.rejects(fs.stat(path.join(root, "selected", "123.pem")));
    assert.throws(() => certificateBundlePath(root, "../../escape"));
    await fs.chmod(root, 0o755);
    await assert.rejects(
      storeCertificateBundle(root, "certificate", "private key"),
    );
    await fs.chmod(root, 0o700);
    const alternateRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "codomain-certificate-link-"),
    );
    try {
      await fs.symlink(
        path.join(root, "generations"),
        path.join(alternateRoot, "generations"),
      );
      await assert.rejects(
        storeCertificateBundle(alternateRoot, "certificate", "private key"),
      );
    } finally {
      await fs.rm(alternateRoot, { recursive: true, force: true });
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
