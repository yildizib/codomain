const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createHash, scryptSync } = require("node:crypto");
const net = require("node:net");
const { Client } = require("pg");

test("recovery is private, single use and invalidates sessions atomically", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-recovery-"));
  const env = {
    ...process.env,
    DATABASE_URL: "postgres://localhost:26539/postgres",
    PUBLIC_ORIGIN: "http://localhost:26541",
    TRUSTED_PROXY_IP: "127.0.0.1",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: "26540",
    SMTP_FROM: "test@example.test",
    PORT: "26541",
  };
  for (const p of ["TERMS", "RULES", "DISCLAIMERS"]) {
    env[`POLICY_${p}_VERSION`] = "v1";
    env[`POLICY_${p}_TEXT`] = "Test";
  }
  let mail = "",
    fail = false,
    app,
    client;
  const smtp = net.createServer((socket) => {
    socket.write("220 localhost ESMTP\r\n");
    let data = false,
      buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      while (buffer.includes("\r\n")) {
        const i = buffer.indexOf("\r\n"),
          line = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        if (data) {
          if (line === ".") {
            data = false;
            socket.write("250 queued\r\n");
          } else mail += line + "\n";
        } else if (/^(EHLO|HELO)/i.test(line))
          socket.write("250 localhost\r\n");
        else if (/^DATA/i.test(line)) {
          if (fail) socket.write("451 failure\r\n");
          else {
            data = true;
            socket.write("354 continue\r\n");
          }
        } else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  const post = (path, body, headers = {}) =>
    fetch(`http://127.0.0.1:26541${path}`, {
      method: "POST",
      headers: {
        origin: env.PUBLIC_ORIGIN,
        "content-type": "application/x-www-form-urlencoded",
        ...headers,
      },
      body: new URLSearchParams(body),
      redirect: "manual",
    });
  const wait = async (fn) => {
    for (let i = 0; i < 100; i++) {
      if (await fn()) return;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw Error("timed out");
  };
  const hash = (s) => createHash("sha256").update(s).digest("hex");
  try {
    await new Promise((r) => smtp.listen(26540, "127.0.0.1", r));
    execFileSync("initdb", ["-D", dir, "-A", "trust", "--no-locale"], {
      stdio: "ignore",
    });
    execFileSync(
      "pg_ctl",
      [
        "-D",
        dir,
        "-o",
        "-p 26539 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    execFileSync("node", ["build/migrate.js"], { env });
    client = new Client({ connectionString: env.DATABASE_URL });
    await client.connect();
    const old = `salt:${scryptSync("old-password-123", "salt", 64).toString("hex")}`;
    const account = (
      await client.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at,status) VALUES ('owner@example.test',$1,'127.0.0.1',now(),'Active') RETURNING id",
        [old],
      )
    ).rows[0].id;
    await client.query(
      "INSERT INTO accounts(email,password_hash,registration_ip) VALUES ('unverified@example.test',$1,'127.0.0.1')",
      [old],
    );
    app = spawn("node", ["build/main.js"], { env, stdio: "ignore" });
    await wait(async () => {
      try {
        return (await fetch("http://127.0.0.1:26541/health")).ok;
      } catch {
        return false;
      }
    });
    const activeSignin = await post("/signin", {
      email: "owner@example.test",
      password: "old-password-123",
    });
    assert.equal(activeSignin.status, 302);
    const activeCookie = activeSignin.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (await post("/credentials/issue", {}, { cookie: activeCookie })).status,
      201,
    );
    const credentialId = (
      await client.query("SELECT id FROM mcp_credentials WHERE account_id=$1", [
        account,
      ])
    ).rows[0].id;
    assert.equal(
      (
        await post(
          `/credentials/${credentialId}/activate`,
          {},
          { cookie: activeCookie },
        )
      ).status,
      302,
    );
    const missing = await (
      await post("/recovery", { email: "missing@example.test" })
    ).text();
    assert.equal(
      await (
        await post("/recovery", { email: "unverified@example.test" })
      ).text(),
      missing,
    );
    const requestLock = new Client({ connectionString: env.DATABASE_URL });
    await requestLock.connect();
    await requestLock.query("BEGIN");
    await requestLock.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [
      account,
    ]);
    const lockedResponse = await Promise.race([
      post("/recovery", { email: "owner@example.test" }).then((response) =>
        response.text(),
      ),
      new Promise((_, reject) =>
        setTimeout(
          () => reject(Error("response waited for account lock")),
          700,
        ),
      ),
    ]);
    assert.equal(lockedResponse, missing);
    await requestLock.query("COMMIT");
    await requestLock.end();
    await wait(async () => {
      if (mail) return true;
      const row = (
        await client.query(
          "SELECT recovery_hash IS NOT NULL AS present FROM accounts WHERE id=$1",
          [account],
        )
      ).rows[0];
      if (!row.present) throw Error("delivery not pending or failed");
      return false;
    });
    const first = mail
      .replace(/=\n/g, "")
      .replace(/=3D/g, "=")
      .match(/http:\/\/localhost:26541\/reset\?token=([a-f0-9]{64})/)[1];
    assert.ok(
      (
        await client.query("SELECT recovery_hash FROM accounts WHERE id=$1", [
          account,
        ])
      ).rows[0].recovery_hash === hash(first),
    );
    await client.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [
      account,
    ]);
    const form = await fetch(`http://127.0.0.1:26541/reset?token=${first}`);
    assert.equal(form.headers.get("cache-control"), "no-store");
    assert.equal(form.headers.get("referrer-policy"), "no-referrer");
    assert.equal(
      (await post("/reset", { token: first, password: "short" })).status,
      400,
    );
    assert.equal(
      (
        await post(
          "/reset",
          { token: first, password: "new-password-123" },
          { origin: "http://evil.test" },
        )
      ).status,
      403,
    );
    const signin = await post("/signin", {
      email: "owner@example.test",
      password: "old-password-123",
    });
    assert.equal(signin.status, 302);
    const cookie = signin.headers.get("set-cookie").split(";")[0];
    const resets = await Promise.all([
      post("/reset", { token: first, password: "new-password-123" }),
      post("/reset", { token: first, password: "other-password-123" }),
    ]);
    assert.deepEqual(resets.map((r) => r.status).sort(), [201, 400]);
    assert.equal(
      (await fetch("http://127.0.0.1:26541/dashboard", { headers: { cookie } }))
        .status,
      401,
    );
    assert.equal(
      (
        await post("/signin", {
          email: "owner@example.test",
          password: "old-password-123",
        })
      ).status,
      401,
    );
    assert.equal(
      (await client.query("SELECT status FROM accounts WHERE id=$1", [account]))
        .rows[0].status,
      "Inactive",
    );
    assert.equal(
      (
        await client.query("SELECT state FROM mcp_credentials WHERE id=$1", [
          credentialId,
        ])
      ).rows[0].state,
      "Active",
    );
    await client.query(
      "UPDATE accounts SET recovery_requested_at=NULL WHERE id=$1",
      [account],
    );
    mail = "";
    fail = true;
    assert.equal(
      await (await post("/recovery", { email: "owner@example.test" })).text(),
      missing,
    );
    await wait(
      async () =>
        (
          await client.query(
            "SELECT recovery_hash IS NULL AND recovery_requested_at IS NOT NULL AS failed FROM accounts WHERE id=$1",
            [account],
          )
        ).rows[0].failed,
    );
    fail = false;
    await client.query(
      "UPDATE accounts SET recovery_requested_at=NULL WHERE id=$1",
      [account],
    );
    await post("/recovery", { email: "owner@example.test" });
    await wait(() => mail.includes("Subject: Reset your password"));
    const second = mail
      .replace(/=\n/g, "")
      .replace(/=3D/g, "=")
      .match(/token=([a-f0-9]{64})/)[1];
    await client.query(
      "UPDATE accounts SET recovery_requested_at=NULL WHERE id=$1",
      [account],
    );
    mail = "";
    await post("/recovery", { email: "owner@example.test" });
    await wait(() => mail.includes("Subject: Reset your password"));
    const third = mail
      .replace(/=\n/g, "")
      .replace(/=3D/g, "=")
      .match(/token=([a-f0-9]{64})/)[1];
    assert.equal(
      (await post("/reset", { token: second, password: "new-password-123" }))
        .status,
      400,
    );
    const currentHash = (
      await client.query("SELECT password_hash FROM accounts WHERE id=$1", [
        account,
      ])
    ).rows[0].password_hash;
    await client.query(
      "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ('rollback-session',$1,now()+interval '1 hour')",
      [account],
    );
    await client.query(
      "CREATE FUNCTION reject_recovery_session_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$",
    );
    await client.query(
      "CREATE TRIGGER reject_recovery_session_delete BEFORE DELETE ON sessions FOR EACH ROW EXECUTE FUNCTION reject_recovery_session_delete()",
    );
    assert.equal(
      (await post("/reset", { token: third, password: "new-password-123" }))
        .status,
      500,
    );
    const unchanged = (
      await client.query(
        "SELECT password_hash,recovery_hash FROM accounts WHERE id=$1",
        [account],
      )
    ).rows[0];
    assert.ok(unchanged.password_hash === currentHash);
    assert.ok(unchanged.recovery_hash === hash(third));
    assert.equal(
      (
        await client.query(
          "SELECT count(*)::int AS n FROM sessions WHERE account_id=$1",
          [account],
        )
      ).rows[0].n,
      1,
    );
    await client.query(
      "DROP TRIGGER reject_recovery_session_delete ON sessions",
    );
    await client.query("DROP FUNCTION reject_recovery_session_delete()");
    await client.query(
      "UPDATE accounts SET recovery_expires_at=clock_timestamp()+interval '300 milliseconds' WHERE id=$1",
      [account],
    );
    const locker = new Client({ connectionString: env.DATABASE_URL });
    await locker.connect();
    await locker.query("BEGIN");
    await locker.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [
      account,
    ]);
    const blockedReset = post("/reset", {
      token: third,
      password: "new-password-123",
    });
    await new Promise((r) => setTimeout(r, 500));
    await locker.query("COMMIT");
    await locker.end();
    assert.equal((await blockedReset).status, 400);
    await client.query(
      "UPDATE accounts SET password_hash=$1,recovery_requested_at=NULL,status='Active' WHERE id=$2",
      [old, account],
    );
    mail = "";
    await post("/recovery", { email: "owner@example.test" });
    await wait(() => mail.includes("Subject: Reset your password"));
    const fourth = mail
      .replace(/=\n/g, "")
      .replace(/=3D/g, "=")
      .match(/token=([a-f0-9]{64})/)[1];
    const oldSignin = await post("/signin", {
      email: "owner@example.test",
      password: "old-password-123",
    });
    const staleCookie = oldSignin.headers.get("set-cookie").split(";")[0];
    const pendingCredential = (
      await client.query(
        "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,'pending-fixture','Pending') RETURNING id",
        [account],
      )
    ).rows[0].id;
    const raceLock = new Client({ connectionString: env.DATABASE_URL });
    await raceLock.connect();
    await raceLock.query("BEGIN");
    await raceLock.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [
      account,
    ]);
    const winningReset = post("/reset", {
      token: fourth,
      password: "new-password-123",
    });
    await new Promise((r) => setTimeout(r, 200));
    const staleSignin = post("/signin", {
      email: "owner@example.test",
      password: "old-password-123",
    });
    const staleIssue = post("/credentials/issue", {}, { cookie: staleCookie });
    const staleTransition = post(
      `/credentials/${pendingCredential}/activate`,
      {},
      { cookie: staleCookie },
    );
    await new Promise((r) => setTimeout(r, 200));
    await raceLock.query("COMMIT");
    await raceLock.end();
    assert.equal((await winningReset).status, 201);
    assert.equal((await staleSignin).status, 401);
    assert.equal((await staleIssue).status, 403);
    assert.equal((await staleTransition).status, 403);
    assert.equal(
      (
        await client.query("SELECT state FROM mcp_credentials WHERE id=$1", [
          pendingCredential,
        ])
      ).rows[0].state,
      "Pending",
    );
    assert.equal(
      (
        await post("/signin", {
          email: "owner@example.test",
          password: "new-password-123",
        })
      ).status,
      302,
    );
    await client.query(
      "UPDATE accounts SET recovery_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [account],
    );
    assert.equal(
      (await post("/reset", { token: second, password: "new-password-123" }))
        .status,
      400,
    );
  } finally {
    if (client) await client.end();
    if (app) {
      app.kill();
      await new Promise((r) => app.on("exit", r));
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
