const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const http = require("node:http");
const { startLiveServer } = require("../build/live");

test("live listener serves only the selected online hostname and sealed manifest", async () => {
  const root = mkdtempSync(join(tmpdir(), "codomain-live-"));
  const key = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  mkdirSync(join(root, key));
  writeFileSync(join(root, key, "1"), "hello");
  writeFileSync(join(root, key, "2"), "body{}");
  process.env.CONTENT_ROOT = root;
  process.env.LIVE_LISTEN_HOST = "127.0.0.1";
  process.env.LIVE_PORT = "28490";
  let online = true;
  const db = {
    query: async (sql, [host]) => {
      assert.match(sql, /p\.state='Online'/);
      assert.match(sql, /v\.site_id=s\.id/);
      assert.match(sql, /u\.account_id=s\.account_id/);
      assert.doesNotMatch(sql, /a\.status/);
      return online && host === "one.sites.example.com"
        ? [
            {
              storage_key: key,
              manifest: [
                { path: "index.html", fileId: "1", size: 5 },
                { path: "css/app.css", fileId: "2", size: 6 },
              ],
            },
          ]
        : [];
    },
  };
  const server = startLiveServer(db);
  const get = (path, host = "one.sites.example.com", method = "GET") =>
    new Promise((resolve, reject) => {
      const req = http.request(
        { host: "127.0.0.1", port: 28490, path, method, headers: { host } },
        (res) => {
          const chunks = [];
          res.on("data", (x) => chunks.push(x));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: Buffer.concat(chunks).toString(),
            }),
          );
        },
      );
      req.on("error", reject);
      req.end();
    });
  try {
    const index = await get("/");
    assert.equal(index.status, 200);
    assert.equal(index.body, "hello");
    assert.equal(index.headers["cache-control"], "no-store");
    const asset = await get("/css/app.css");
    assert.equal(asset.body, "body{}");
    assert.match(asset.headers["content-type"], /text\/css/);
    assert.equal(
      (await get("/", "ONE.SITES.EXAMPLE.COM:443", "HEAD")).status,
      200,
    );
    assert.equal((await get("/missing")).status, 404);
    assert.equal((await get("/", "other.sites.example.com")).status, 404);
    assert.equal((await get("/", "one.sites.example.com", "POST")).status, 404);
    online = false;
    assert.equal((await get("/")).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  }
});
