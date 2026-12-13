const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash, randomBytes } = require("node:crypto");
const { spawn } = require("node:child_process");
const {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const http = require("node:http");
const { once } = require("node:events");
const { startPreviewServer } = require("../build/preview");

test(
  "Chrome applies authorized linked CSS while static restrictions remain enforced",
  { skip: process.env.T29_CHROME_FIXTURE !== "1", timeout: 30000 },
  async () => {
    const root = mkdtempSync(join(tmpdir(), "codomain-t29-chrome-"));
    const profile = join(root, "profile");
    const key = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    const label = `pv-${randomBytes(16).toString("hex")}`;
    const token = randomBytes(32).toString("hex");
    const digest = (value) => createHash("sha256").update(value).digest("hex");
    const html =
      '<!doctype html><link rel="stylesheet" href="/app.css"><p id="marker">Preview</p><script>window.fixtureScriptRan = true</script><form method="post" action="/form"><button>Submit</button></form>';
    const css = "p { color: rgb(1, 2, 3); }";
    mkdirSync(join(root, key));
    writeFileSync(join(root, key, "1"), html);
    writeFileSync(join(root, key, "2"), css);
    Object.assign(process.env, {
      STATIC_PLATFORM_PREVIEW: "true",
      PREVIEW_BASE_DOMAIN: "sites.example.com",
      PLATFORM_BASE_DOMAIN: "sites.example.com",
      SERVICE_HOST: "sites.example.com",
      CONTENT_ROOT: root,
      PREVIEW_LISTEN_HOST: "127.0.0.1",
      PREVIEW_PORT: "0",
    });
    let sessionHash;
    let active = true;
    const db = {
      query: async (sql, args) => {
        if (!active || args[0] !== label) return [];
        if (sql.startsWith("UPDATE")) {
          if (args[1] !== digest(token)) return [];
          sessionHash = args[2];
          return [{ id: "1" }];
        }
        if (args[1] !== (args[2] ? sessionHash : digest(token))) return [];
        return [
          {
            storage_key: key,
            remaining_seconds: 120,
            manifest: [
              {
                path: "index.html",
                fileId: "1",
                size: Buffer.byteLength(html),
              },
              { path: "app.css", fileId: "2", size: Buffer.byteLength(css) },
            ],
          },
        ];
      },
    };
    const preview = startPreviewServer(db);
    await once(preview, "listening");
    let posts = 0;
    const requests = [];
    const statuses = [];
    const proxy = http.createServer((req, res) => {
      requests.push(
        req.url.startsWith("/open/") ? "/open/[redacted]" : req.url,
      );
      if (req.method === "POST") posts++;
      const upstream = http.request(
        {
          hostname: "127.0.0.1",
          port: preview.address().port,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, host: `${label}.sites.example.com` },
        },
        (response) => {
          statuses.push({
            path: req.url.startsWith("/open/") ? "/open/[redacted]" : req.url,
            status: response.statusCode,
          });
          res.writeHead(response.statusCode, response.headers);
          response.pipe(res);
        },
      );
      upstream.on("error", () => {
        res.writeHead(502);
        res.end();
      });
      req.pipe(upstream);
    });
    proxy.listen(0, "127.0.0.1");
    await once(proxy, "listening");
    const origin = `http://127.0.0.1:${proxy.address().port}`;
    const chrome = spawn(
      process.env.T29_CHROME_BIN ||
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      [
        "--headless=new",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-sync",
        "--disable-crash-reporter",
        "--password-store=basic",
        "--use-mock-keychain",
        "--no-proxy-server",
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
        "--remote-debugging-port=0",
        `--user-data-dir=${profile}`,
        "about:blank",
      ],
      { stdio: "ignore", env: { ...process.env, HOME: root } },
    );
    let ws;
    try {
      assert.equal((await fetch(`${origin}/app.css`)).status, 404);
      const activePort = join(profile, "DevToolsActivePort");
      for (
        let i = 0;
        i < 100 && !existsSync(activePort) && chrome.exitCode === null;
        i++
      )
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.ok(existsSync(activePort), "disposable Chrome DevTools endpoint");
      const [port, browserPath] = readFileSync(activePort, "utf8")
        .trim()
        .split("\n");
      ws = new WebSocket(`ws://127.0.0.1:${port}${browserPath}`);
      await once(ws, "open");
      let nextId = 0;
      const pending = new Map();
      const responses = [];
      ws.addEventListener("message", (event) => {
        const message = JSON.parse(event.data);
        if (message.id && pending.has(message.id)) {
          const { resolve, reject } = pending.get(message.id);
          pending.delete(message.id);
          if (message.error) reject(new Error(message.error.message));
          else resolve(message.result);
        }
        if (message.method === "Network.responseReceived")
          responses.push(message.params);
      });
      const call = (method, params = {}, sessionId) =>
        new Promise((resolve, reject) => {
          const id = ++nextId;
          pending.set(id, { resolve, reject });
          ws.send(
            JSON.stringify({
              id,
              method,
              params,
              ...(sessionId ? { sessionId } : {}),
            }),
          );
        });
      const { targetId } = await call("Target.createTarget", {
        url: "about:blank",
      });
      const { sessionId } = await call("Target.attachToTarget", {
        targetId,
        flatten: true,
      });
      await call("Network.enable", {}, sessionId);
      await call("Page.enable", {}, sessionId);
      const navigation = await call(
        "Page.navigate",
        { url: `${origin}/open/${token}` },
        sessionId,
      );
      let observed;
      let state;
      for (let i = 0; i < 100; i++) {
        const result = await call(
          "Runtime.evaluate",
          {
            expression:
              "document.readyState === 'complete' && !!document.querySelector('#marker')",
            returnByValue: true,
          },
          sessionId,
        );
        state = result.result.value;
        if (
          result.result.value &&
          statuses.filter((item) => item.path === "/app.css").length >= 2
        ) {
          observed = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.ok(
        observed,
        `authorized document and linked stylesheet loaded; state=${state}; navigation=${navigation.errorText || "ok"}; requests=${requests.join(",")}`,
      );
      assert.equal(
        statuses.filter((item) => item.path === "/app.css").at(-1).status,
        200,
        "browser stylesheet response",
      );
      const cssResponse = responses.find((item) =>
        item.response.url.endsWith("/app.css"),
      );
      assert.equal(cssResponse.response.status, 200);
      const body = await call(
        "Network.getResponseBody",
        { requestId: cssResponse.requestId },
        sessionId,
      );
      assert.equal(
        body.base64Encoded
          ? Buffer.from(body.body, "base64").toString()
          : body.body,
        css,
      );
      const result = await call(
        "Runtime.evaluate",
        {
          expression:
            "({color:getComputedStyle(document.querySelector('#marker')).color, script:window.fixtureScriptRan === true, secure:window.isSecureContext})",
          returnByValue: true,
        },
        sessionId,
      );
      assert.deepEqual(result.result.value, {
        color: "rgb(1, 2, 3)",
        script: false,
        secure: true,
      });
      const cookies = await call(
        "Network.getCookies",
        { urls: [origin] },
        sessionId,
      );
      const cookie = cookies.cookies.find(
        (item) => item.name === "__Host-preview",
      );
      assert.ok(
        cookie &&
          cookie.secure &&
          cookie.httpOnly &&
          cookie.sameSite === "Strict" &&
          !cookie.domain.startsWith("."),
      );
      await call(
        "Runtime.evaluate",
        { expression: "document.querySelector('button').click()" },
        sessionId,
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.equal(posts, 0, "sandbox and form-action prevent form submission");
      active = false;
      const denied = await fetch(`${origin}/app.css`);
      assert.equal(denied.status, 404);
    } finally {
      if (ws) ws.close();
      if (chrome.exitCode === null) {
        const exited = once(chrome, "exit");
        chrome.kill("SIGTERM");
        await exited;
      }
      await Promise.all([
        new Promise((resolve) => proxy.close(resolve)),
        new Promise((resolve) => preview.close(resolve)),
      ]);
      rmSync(root, { recursive: true, force: true });
    }
  },
);
