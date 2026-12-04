const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const net = require("node:net");
const { Client } = require("pg");

test("registration, consent evidence, verification and both statuses", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-pg-"));
  const port = 25439;
  let app;
  let email = "";
  let failMail = true;
  const smtp = net.createServer((socket) => {
    socket.write("220 localhost ESMTP\r\n");
    let data = false;
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      while (buffer.includes("\r\n")) {
        const i = buffer.indexOf("\r\n");
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        if (data) {
          if (line === ".") {
            data = false;
            socket.write("250 queued\r\n");
          } else email += line + "\n";
        } else if (/^(EHLO|HELO)/i.test(line))
          socket.write("250 localhost\r\n");
        else if (/^DATA/i.test(line)) {
          if (failMail) socket.write("451 temporary failure\r\n");
          else {
            data = true;
            socket.write("354 continue\r\n");
          }
        } else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise((resolve) => smtp.listen(25440, "127.0.0.1", resolve));
  const env = {
    ...process.env,
    DATABASE_URL: `postgres://localhost:${port}/postgres`,
    PUBLIC_ORIGIN: "http://localhost:25441",
    TRUSTED_PROXY_IP: "127.0.0.1",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: "25440",
    SMTP_FROM: "test@example.test",
    PORT: "25441",
  };
  for (const p of ["TERMS", "RULES", "DISCLAIMERS"]) {
    env[`POLICY_${p}_VERSION`] = "v1";
    env[`POLICY_${p}_TEXT`] = `Test ${p}`;
  }
  const post = (path, body, headers = {}) =>
    fetch(`http://127.0.0.1:25441${path}`, {
      method: "POST",
      headers: {
        origin: env.PUBLIC_ORIGIN,
        "content-type": "application/x-www-form-urlencoded",
        ...headers,
      },
      body: new URLSearchParams(body),
      redirect: "manual",
    });
  try {
    execFileSync("initdb", ["-D", dir, "-A", "trust", "--no-locale"], {
      stdio: "ignore",
    });
    execFileSync(
      "pg_ctl",
      [
        "-D",
        dir,
        "-o",
        `-p ${port} -h 127.0.0.1`,
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    execFileSync("node", ["build/migrate.js"], { env });
    app = spawn("node", ["build/main.js"], { env, stdio: "ignore" });
    for (let i = 0; i < 100; i++) {
      try {
        await fetch("http://127.0.0.1:25441/");
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    const base = {
      email: "user@example.test",
      password: "long-password-123",
      terms: "v1",
      rules: "v1",
      disclaimers: "v1",
    };
    assert.equal((await post("/register", base)).status, 403);
    const headers = { "x-forwarded-for": "203.0.113.42" };
    assert.equal(
      (await post("/register", { ...base, rules: "" }, headers)).status,
      400,
    );
    assert.equal((await post("/register", base, headers)).status, 503);
    const missing = await (
      await post("/resend", { ...base, email: "missing@example.test" })
    ).text();
    const wrong = await (
      await post("/resend", { ...base, password: "wrong" })
    ).text();
    assert.equal(missing, wrong);
    failMail = false;
    const retry = await (await post("/resend", base)).text();
    assert.equal(retry, missing);
    assert.equal((await post("/signin", base)).status, 401);
    const client = new Client({ connectionString: env.DATABASE_URL });
    await client.connect();
    const records = await client.query(
      "SELECT a.registration_ip::text, c.policy,c.version,c.policy_text,c.accepted_at FROM accounts a JOIN policy_consents c ON c.account_id=a.id ORDER BY c.policy",
    );
    assert.equal(records.rows.length, 3);
    assert.equal(records.rows[0].registration_ip, "203.0.113.42/32");
    assert.ok(
      records.rows.every(
        (r) =>
          r.version === "v1" &&
          r.policy_text.startsWith("Test ") &&
          r.accepted_at,
      ),
    );
    const match = email
      .replace(/=\n/g, "")
      .replace(/=3D/g, "=")
      .match(/\/verify\?token=([a-f0-9]{64})/);
    assert.ok(match, email);
    assert.equal(
      (await fetch(`http://127.0.0.1:25441/verify?token=${match[1]}`)).status,
      200,
    );
    const login = await post("/signin", base);
    assert.equal(login.status, 302);
    const session = login.headers.get("set-cookie").split(";")[0];
    const dashboard = () =>
      fetch("http://127.0.0.1:25441/dashboard", {
        headers: { cookie: session },
      });
    assert.match(await (await dashboard()).text(), /green[^>]*>● Active/);
    await client.query("UPDATE accounts SET status='Inactive'");
    assert.match(await (await dashboard()).text(), /red[^>]*>● Inactive/);
    await client.end();
  } finally {
    if (app) {
      app.kill();
      await new Promise((resolve) => app.on("exit", resolve));
    }
    smtp.close();
    try {
      execFileSync("pg_ctl", ["-D", dir, "stop", "-m", "immediate"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
