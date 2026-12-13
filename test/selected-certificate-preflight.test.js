const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const { execFileSync, spawnSync } = require("node:child_process");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { once } = require("node:events");
const {
  checkSelectedCertificates,
} = require("../build/selected-certificate-preflight");
const { startTlsPermission } = require("../build/tls-permission");
const { CaddyProvisioner } = require("../build/caddy-provisioner");

test("selected material preflight covers actual certificates and fails closed on restart and reload", async () => {
  const root = fs.mkdtempSync(join(tmpdir(), "codomain-selected-check-"));
  const selected = join(root, "selected");
  fs.mkdirSync(selected, { mode: 0o700 });
  const bundle = join(selected, "1.pem");
  const make = (san) => {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        join(root, "key"),
        "-out",
        join(root, "cert"),
        "-days",
        "1",
        "-subj",
        "/CN=fixture",
        "-addext",
        `subjectAltName=${san}`,
      ],
      { stdio: "ignore" },
    );
    fs.writeFileSync(
      bundle,
      Buffer.concat([
        fs.readFileSync(join(root, "cert")),
        fs.readFileSync(join(root, "key")),
      ]),
      { mode: 0o600 },
    );
    fs.chmodSync(bundle, 0o600);
  };
  Object.assign(process.env, {
    STATIC_PLATFORM_PREVIEW: "true",
    HTTPS_ROOT: root,
    PLATFORM_BASE_DOMAIN: "sites.example.com",
    PREVIEW_BASE_DOMAIN: "sites.example.com",
    SERVICE_HOST: "sites.example.com",
    TLS_PERMISSION_HOST: "127.0.0.1",
    TLS_PERMISSION_PORT: "0",
    TRUSTED_PROXY_IP: "127.0.0.1",
  });
  const db = { query: async () => [{ found: false }] };
  const permission = startTlsPermission(db);
  await once(permission, "listening");
  const status = async () =>
    (await fetch(`http://127.0.0.1:${permission.address().port}/tls/startup`))
      .status;
  let requests = 0;
  const socket = join(root, "admin.sock");
  const admin = http.createServer((_req, res) => {
    requests++;
    res.end("{}");
  });
  admin.listen(socket);
  await once(admin, "listening");
  const provisioner = new CaddyProvisioner(socket, "127.0.0.1");
  try {
    make("DNS:customer.example.net");
    await checkSelectedCertificates(root, "sites.example.com");
    assert.equal(await status(), 200);
    await provisioner.reload();
    assert.equal(requests, 2);
    for (const san of [
      `DNS:pv-${"a".repeat(32)}.sites.example.com`,
      "DNS:*.sites.example.com",
      "DNS:sites.example.com",
      `DNS:customer.example.net,DNS:pv-${"b".repeat(32)}.sites.example.com`,
    ]) {
      make(san);
      await assert.rejects(
        checkSelectedCertificates(root, "sites.example.com"),
        /unsafe or conflict/,
      );
      assert.equal(await status(), 403);
      await assert.rejects(provisioner.reload(), /Caddy reload failed/);
      assert.equal(requests, 2);
    }
    fs.writeFileSync(bundle, "not a certificate");
    await assert.rejects(
      checkSelectedCertificates(root, "sites.example.com"),
      /unsafe or conflict/,
    );
    assert.equal(await status(), 403);
    make("DNS:customer.example.net");
    const oldCertificate = fs.readFileSync(join(root, "cert"));
    make("DNS:other.example.net");
    fs.writeFileSync(
      bundle,
      Buffer.concat([oldCertificate, fs.readFileSync(join(root, "key"))]),
      { mode: 0o600 },
    );
    await assert.rejects(
      checkSelectedCertificates(root, "sites.example.com"),
      /unsafe or conflict/,
    );
    fs.writeFileSync(bundle, "x".repeat(256 * 1024 + 1));
    await assert.rejects(
      checkSelectedCertificates(root, "sites.example.com"),
      /unsafe or conflict/,
    );
    fs.chmodSync(selected, 0o755);
    await assert.rejects(
      checkSelectedCertificates(root, "sites.example.com"),
      /unsafe or conflict/,
    );
    fs.chmodSync(selected, 0o700);
    fs.unlinkSync(bundle);
    fs.symlinkSync(join(root, "cert"), bundle);
    await assert.rejects(
      checkSelectedCertificates(root, "sites.example.com"),
      /unsafe or conflict/,
    );
    fs.unlinkSync(bundle);
    fs.mkdirSync(join(selected, "unexpected"));
    await assert.rejects(
      checkSelectedCertificates(root, "sites.example.com"),
      /unsafe or conflict/,
    );
    fs.rmdirSync(join(selected, "unexpected"));
    await assert.rejects(
      checkSelectedCertificates(join(root, "missing"), "sites.example.com"),
      /unsafe or conflict/,
    );
  } finally {
    await Promise.all([
      new Promise((resolve) => permission.close(resolve)),
      new Promise((resolve) => admin.close(resolve)),
    ]);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Caddy entrypoint performs a fresh fail-closed gate on every pilot start", () => {
  const root = fs.mkdtempSync(join(tmpdir(), "codomain-caddy-gate-"));
  try {
    const marker = join(root, "started");
    fs.writeFileSync(join(root, "wget"), '#!/bin/sh\n[ "$GATE" = allow ]\n', {
      mode: 0o755,
    });
    fs.writeFileSync(
      join(root, "caddy"),
      '#!/bin/sh\nprintf started > "$MARKER"\n',
      { mode: 0o755 },
    );
    const run = (gate, pilot = true) =>
      spawnSync("sh", ["deploy/caddy-start.sh"], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${root}:${process.env.PATH}`,
          STATIC_PLATFORM_PREVIEW: pilot ? "true" : "false",
          CADDYFILE: pilot ? "Caddyfile.static-pilot" : "Caddyfile",
          GATE: gate,
          MARKER: marker,
        },
      });
    assert.equal(run("allow").status, 0);
    assert.equal(fs.readFileSync(marker, "utf8"), "started");
    fs.unlinkSync(marker);
    assert.equal(run("deny").status, 1);
    assert.equal(fs.existsSync(marker), false);
    assert.equal(run("allow").status, 0);
    fs.unlinkSync(marker);
    assert.equal(run("deny", false).status, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
