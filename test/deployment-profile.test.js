const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  chmodSync,
  rmSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

test("deployment rejects mismatched static pilot profiles before Docker access", () => {
  const common = {
    ...process.env,
    APP_IMAGE: `fixture@sha256:${"a".repeat(64)}`,
    SERVICE_HOST: "sites.example.com",
    PLATFORM_BASE_DOMAIN: "sites.example.com",
    PREVIEW_BASE_DOMAIN: "sites.example.com",
    PUBLIC_ORIGIN: "https://sites.example.com",
  };
  for (const overrides of [
    { STATIC_PLATFORM_PREVIEW: "true", CADDYFILE: "Caddyfile" },
    { STATIC_PLATFORM_PREVIEW: "false", CADDYFILE: "Caddyfile.static-pilot" },
    {
      STATIC_PLATFORM_PREVIEW: "true",
      CADDYFILE: "Caddyfile.static-pilot",
      PREVIEW_BASE_DOMAIN: "other.example.com",
    },
    {
      STATIC_PLATFORM_PREVIEW: "true",
      CADDYFILE: "Caddyfile.static-pilot",
      PUBLIC_ORIGIN: "http://sites.example.com",
    },
  ]) {
    const result = spawnSync("sh", ["deploy/deploy.sh"], {
      env: { ...common, ...overrides },
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /profile|static pilot requires/);
  }
});

test("pilot rollout stops old Caddy before migration and aborts if stop fails", () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-deploy-order-"));
  const log = join(dir, "calls");
  try {
    const docker = join(dir, "docker");
    writeFileSync(
      docker,
      '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CALLS"\ncase "$*" in *"stop caddy"*) [ "${FAIL_STOP:-false}" != true ] || exit 1;; esac\nexit 0\n',
      { mode: 0o755 },
    );
    const run = (fail) =>
      spawnSync("sh", ["deploy/deploy.sh"], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${dir}:${process.env.PATH}`,
          CALLS: log,
          FAIL_STOP: fail ? "true" : "false",
          APP_IMAGE: `fixture@sha256:${"a".repeat(64)}`,
          STATIC_PLATFORM_PREVIEW: "true",
          CADDYFILE: "Caddyfile.static-pilot",
          SERVICE_HOST: "sites.example.com",
          PLATFORM_BASE_DOMAIN: "sites.example.com",
          PREVIEW_BASE_DOMAIN: "sites.example.com",
          PUBLIC_ORIGIN: "https://sites.example.com",
        },
      });
    assert.equal(run(false).status, 0);
    const calls = readFileSync(log, "utf8").split("\n");
    const stop = calls.findIndex((line) => line.includes("stop caddy"));
    const migration = calls.findIndex((line) => line.includes("migration run"));
    const start = calls.findIndex((line) =>
      line.includes("up -d --wait --remove-orphans"),
    );
    assert.ok(stop >= 0 && migration > stop && start > migration);
    writeFileSync(log, "");
    assert.notEqual(run(true).status, 0);
    assert.doesNotMatch(readFileSync(log, "utf8"), /migration run|up -d/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("matching default and pilot profiles pass the profile gate", () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-deploy-profile-"));
  try {
    const docker = join(dir, "docker");
    writeFileSync(
      docker,
      "#!/bin/sh\n[ \"$1 $2\" = 'compose version' ] && exit 0\nexit 1\n",
    );
    chmodSync(docker, 0o755);
    for (const profile of [
      { STATIC_PLATFORM_PREVIEW: "false", CADDYFILE: "Caddyfile" },
      { STATIC_PLATFORM_PREVIEW: "true", CADDYFILE: "Caddyfile.static-pilot" },
    ]) {
      const result = spawnSync("sh", ["deploy/deploy.sh"], {
        env: {
          ...process.env,
          ...profile,
          PATH: `${dir}:${process.env.PATH}`,
          APP_IMAGE: `fixture@sha256:${"a".repeat(64)}`,
          SERVICE_HOST: "sites.example.com",
          PLATFORM_BASE_DOMAIN: "sites.example.com",
          PREVIEW_BASE_DOMAIN: "sites.example.com",
          PUBLIC_ORIGIN: "https://sites.example.com",
        },
        encoding: "utf8",
      });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /missing required volume: codomain_postgres/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
