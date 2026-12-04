const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { startTlsPermission } = require("../build/tls-permission");

test("TLS permission only allows active platform records for a single label", async () => {
  process.env.PLATFORM_BASE_DOMAIN = "example.test";
  process.env.TLS_PERMISSION_HOST = "127.0.0.1";
  process.env.TRUSTED_PROXY_IP = "127.0.0.1";
  let fail = false;
  const queried = [];
  const server = startTlsPermission({
    query: async (_sql, [domain]) => {
      queried.push(domain);
      if (fail) throw new Error("database unavailable");
      return domain === "active.example.test" ? [{}] : [];
    },
  });
  await once(server, "listening");
  const ask = async (domain) =>
    (
      await fetch(
        `http://127.0.0.1:3002/tls/permission?domain=${encodeURIComponent(domain)}`,
      )
    ).status;
  try {
    assert.equal(await ask("ACTIVE.example.test"), 200);
    for (const domain of [
      "missing.example.test",
      "a.b.example.test",
      "example.test",
      "active.example.test.evil",
      "active.other.test",
      "-a.example.test",
    ]) {
      assert.equal(await ask(domain), 403, domain);
    }
    assert.deepEqual(queried, ["active.example.test", "missing.example.test"]);
    fail = true;
    assert.equal(await ask("active.example.test"), 403);
    assert.equal(
      (
        await fetch(
          "http://127.0.0.1:3002/tls/permission?domain=active.example.test&domain=other.example.test",
        )
      ).status,
      403,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
