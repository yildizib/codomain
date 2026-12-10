const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const net = require("node:net");
const { createHash } = require("node:crypto");
const { Client } = require("pg");

test("registration, consent evidence, verification and both statuses", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-pg-"));
  const quarantine = mkdtempSync(join(tmpdir(), "codomain-quarantine-"));
  const port = 26439;
  let app;
  let mcp;
  let mcpSecond;
  let caddy;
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
  await new Promise((resolve) => smtp.listen(26440, "127.0.0.1", resolve));
  const env = {
    ...process.env,
    DATABASE_URL: `postgres://localhost:${port}/postgres`,
    PUBLIC_ORIGIN: "http://localhost:26441",
    TRUSTED_PROXY_IP: "127.0.0.1",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: "26440",
    SMTP_FROM: "test@example.test",
    PORT: "26441",
    LIVE_LISTEN_HOST: "127.0.0.1",
    LIVE_PORT: "26449",
    CONTENT_ROOT: quarantine,
    PLATFORM_BASE_DOMAIN: "sites.example.test",
    TLS_PERMISSION_HOST: "127.0.0.1",
    TLS_PERMISSION_PORT: "26448",
  };
  for (const p of ["TERMS", "RULES", "DISCLAIMERS"]) {
    env[`POLICY_${p}_VERSION`] = "v1";
    env[`POLICY_${p}_TEXT`] = `Test ${p}`;
  }
  const post = (path, body, headers = {}) =>
    fetch(`http://127.0.0.1:26441${path}`, {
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
    const admin = new Client({ connectionString: env.DATABASE_URL });
    await admin.connect();
    await admin.query("CREATE DATABASE upgrade_fixture");
    await admin.end();
    const upgradeEnv = {
      ...env,
      DATABASE_URL: `postgres://localhost:${port}/upgrade_fixture`,
    };
    execFileSync(
      "node",
      [
        "-e",
        `require('reflect-metadata'); const {DataSource}=require('typeorm'); const {Registration1700000000000}=require('./build/database'); (async()=>{const db=new DataSource({type:'postgres',url:process.env.DATABASE_URL,migrations:[Registration1700000000000]});await db.initialize();await db.runMigrations();await db.query("INSERT INTO accounts(email,password_hash,registration_ip) VALUES ('old@example.test','hash','192.0.2.1')");await db.query("INSERT INTO accounts(email,password_hash,registration_ip,verified_at,status) VALUES ('legacy-verified@example.test','hash','192.0.2.3','2020-01-01T00:00:00Z','Inactive')");await db.query("INSERT INTO policy_consents VALUES (1,'terms','v1','old terms',now())");await db.query("INSERT INTO account_history(account_id,new_state,actor,source) VALUES (1,'Active','customer','dashboard')");await db.query("INSERT INTO sessions VALUES ('old-session',1,now()+interval '1 day')");await db.destroy()})().catch(e=>{console.error(e);process.exit(1)})`,
      ],
      { env: upgradeEnv },
    );
    execFileSync("node", ["build/migrate.js"], { env: upgradeEnv });
    const upgraded = new Client({ connectionString: upgradeEnv.DATABASE_URL });
    await upgraded.connect();
    const old = await upgraded.query(
      "SELECT a.id, a.status, a.registration_ip::text, c.policy, s.token_hash, h.id AS history_id, h.new_state FROM accounts a JOIN policy_consents c ON c.account_id=a.id JOIN sessions s ON s.account_id=a.id JOIN account_history h ON h.account_id=a.id",
    );
    assert.deepEqual(
      { ...old.rows[0] },
      {
        id: "1",
        status: "Active",
        registration_ip: "192.0.2.1/32",
        policy: "terms",
        token_hash: "old-session",
        history_id: "3",
        new_state: "Active",
      },
    );
    const legacyVerified = (
      await upgraded.query(
        "SELECT verified_at,status,recovery_recipient,verification_recipient FROM accounts WHERE email='legacy-verified@example.test'",
      )
    ).rows[0];
    assert.equal(legacyVerified.status, "Inactive");
    assert.equal(
      legacyVerified.verified_at.toISOString(),
      "2020-01-01T00:00:00.000Z",
    );
    assert.equal(legacyVerified.recovery_recipient, null);
    assert.equal(legacyVerified.verification_recipient, null);
    const newAccount = await upgraded.query(
      "INSERT INTO accounts(email,password_hash,registration_ip) VALUES ('next@example.test','hash','192.0.2.2') RETURNING id",
    );
    const newHistory = await upgraded.query(
      "INSERT INTO account_history(account_id,new_state,actor,source) VALUES ($1,'Active','customer','dashboard') RETURNING id",
      [newAccount.rows[0].id],
    );
    assert.notEqual(newAccount.rows[0].id, newHistory.rows[0].id);
    await upgraded.end();
    execFileSync(
      "node",
      [
        "-e",
        `require('reflect-metadata');const {database}=require('./build/database');(async()=>{const db=database();await db.initialize();await db.undoLastMigration();await db.runMigrations();await db.destroy()})().catch(e=>{console.error(e);process.exit(1)})`,
      ],
      { env: upgradeEnv },
    );
    execFileSync("node", ["build/migrate.js"], { env });
    app = spawn("node", ["build/main.js"], { env, stdio: "ignore" });
    mcp = spawn("node", ["build/mcp.js"], {
      env: {
        ...env,
        PUBLIC_ORIGIN:
          process.env.CODOMAIN_TEST_CODEX === "1"
            ? "https://codomain-test:26443"
            : "https://codomain.example.test",
        QUARANTINE_ROOT: quarantine,
        MCP_PORT: "26442",
        MCP_LISTEN_HOST: "0.0.0.0",
      },
      stdio: "ignore",
    });
    for (let i = 0; i < 100; i++) {
      try {
        await fetch("http://127.0.0.1:26441/");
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
    await client.query(
      `CREATE FUNCTION reject_verification_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.new_state = 'Verified' THEN RAISE EXCEPTION 'test failure'; END IF; RETURN NEW; END $$`,
    );
    await client.query(
      "CREATE TRIGGER reject_verification BEFORE INSERT ON account_history FOR EACH ROW EXECUTE FUNCTION reject_verification_history()",
    );
    assert.equal(
      (await fetch(`http://127.0.0.1:26441/verify?token=${match[1]}`)).status,
      500,
    );
    const failedVerification = await client.query(
      "SELECT verified_at,verification_hash FROM accounts",
    );
    assert.equal(failedVerification.rows[0].verified_at, null);
    assert.ok(failedVerification.rows[0].verification_hash);
    await client.query("DROP TRIGGER reject_verification ON account_history");
    await client.query("DROP FUNCTION reject_verification_history()");
    const verifications = await Promise.all(
      Array.from({ length: 3 }, () =>
        fetch(`http://127.0.0.1:26441/verify?token=${match[1]}`),
      ),
    );
    assert.deepEqual(
      verifications.map((r) => r.status).sort(),
      [200, 400, 400],
    );
    assert.equal(
      (await fetch(`http://127.0.0.1:26441/verify?token=${match[1]}`)).status,
      400,
    );
    const history = await client.query(
      "SELECT previous_state,new_state,actor,source FROM account_history ORDER BY id",
    );
    assert.deepEqual(history.rows, [
      {
        previous_state: null,
        new_state: "Active",
        actor: "customer",
        source: "dashboard",
      },
      {
        previous_state: "Unverified",
        new_state: "Verified",
        actor: "customer",
        source: "dashboard",
      },
    ]);
    const ids = await client.query(
      "SELECT id FROM accounts UNION ALL SELECT id FROM account_history",
    );
    assert.equal(new Set(ids.rows.map((row) => row.id)).size, ids.rows.length);
    const login = await post("/signin", base);
    assert.equal(login.status, 302);
    assert.match(
      login.headers.get("set-cookie"),
      /^__Host-session=.*; Path=\/;.*HttpOnly; Secure; SameSite=Strict/,
    );
    const session = login.headers.get("set-cookie").split(";")[0];
    await client.query(
      `CREATE FUNCTION reject_credential_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$`,
    );
    await client.query(
      "CREATE TRIGGER reject_credential BEFORE INSERT ON credential_history FOR EACH ROW EXECUTE FUNCTION reject_credential_history()",
    );
    assert.equal(
      (await post("/credentials/issue", {}, { cookie: session })).status,
      500,
    );
    assert.equal(
      Number(
        (await client.query("SELECT count(*) FROM mcp_credentials")).rows[0]
          .count,
      ),
      0,
    );
    await client.query("DROP TRIGGER reject_credential ON credential_history");
    await client.query("DROP FUNCTION reject_credential_history()");
    const issue = await post("/credentials/issue", {}, { cookie: session });
    assert.equal(issue.status, 201);
    const issuedText = await issue.text();
    const issuedToken = issuedText.match(/<code>([a-f0-9]{64})<\/code>/)[1];
    const issuedId = issuedText.match(/Token (\d+) is pending/)[1];
    const listed = await (
      await fetch("http://127.0.0.1:26441/credentials", {
        headers: { cookie: session },
      })
    ).text();
    assert.ok(!listed.includes(issuedToken));
    const stored = await client.query(
      "SELECT token_hash,state FROM mcp_credentials WHERE id=$1",
      [issuedId],
    );
    assert.notEqual(stored.rows[0].token_hash, issuedToken);
    assert.equal(stored.rows[0].state, "Pending");
    const auth = { Authorization: `Bearer ${issuedToken}` };
    assert.equal(
      (
        await fetch("http://127.0.0.1:26442/mcp", {
          method: "POST",
          headers: auth,
        })
      ).status,
      401,
    );
    assert.equal(
      (await post(`/credentials/${issuedId}/activate`, {}, { cookie: session }))
        .status,
      302,
    );
    const account = (await client.query("SELECT id FROM accounts")).rows[0].id;
    const own = (
      await client.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'own') RETURNING id",
        [account],
      )
    ).rows[0].id;
    const foreignAccount = (
      await client.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('other@example.test','x','192.0.2.2',now()) RETURNING id",
      )
    ).rows[0].id;
    const foreign = (
      await client.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'foreign') RETURNING id",
        [foreignAccount],
      )
    ).rows[0].id;
    if (process.env.MCP_TEST_CADDY === "1") {
      caddy = spawn(
        "docker",
        [
          "run",
          "--rm",
          "--name",
          "codomain-f002-test-caddy",
          "-p",
          "127.0.0.1:26443:8080",
          "caddy:2.10.2-alpine",
          "caddy",
          "reverse-proxy",
          "--from",
          ":8080",
          "--to",
          "host.docker.internal:26442",
        ],
        { stdio: "ignore" },
      );
      for (let i = 0; i < 100; i++) {
        try {
          await fetch("http://127.0.0.1:26443/health");
          break;
        } catch {
          await new Promise((r) => setTimeout(r, 50));
        }
      }
    }
    const {
      Client: McpClient,
    } = require("@modelcontextprotocol/sdk/client/index.js");
    const {
      StreamableHTTPClientTransport,
    } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
    const mcpClient = new McpClient({ name: "test-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL(
        `http://127.0.0.1:${process.env.MCP_TEST_CADDY === "1" ? 26443 : 26442}/mcp`,
      ),
      { requestInit: { headers: auth } },
    );
    const connectionCount = async () =>
      Number(
        (
          await client.query(
            "SELECT count(*) FROM customer_activity_observations WHERE credential_id=$1 AND action='connection'",
            [issuedId],
          )
        ).rows[0].count,
      );
    assert.equal(await connectionCount(), 0);
    await mcpClient.connect(transport);
    assert.equal(await connectionCount(), 1);
    const malformed = await fetch(
      `http://127.0.0.1:${process.env.MCP_TEST_CADDY === "1" ? 26443 : 26442}/mcp`,
      {
        method: "POST",
        headers: {
          ...auth,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 9,
          method: "initialize",
          params: {},
        }),
      },
    );
    assert.match(await malformed.text(), /"error"/);
    assert.equal(await connectionCount(), 1);
    assert.ok(
      (await mcpClient.listTools()).tools.some((t) => t.name === "site_read"),
    );
    const call = (name, args = {}) =>
      mcpClient.callTool({ name, arguments: args });
    const content = Buffer.from('{"message":"streamed json"}');
    const digest = createHash("sha256").update(content).digest("hex");
    const input = {
      site_id: own,
      request_key: "request-1",
      files: [{ path: "index.json", size: content.length, sha256: digest }],
    };
    const started = JSON.parse(
      (await call("upload_start", input)).content[0].text,
    );
    const file = started.files[0];
    assert.equal(
      file.url,
      `${process.env.CODOMAIN_TEST_CODEX === "1" ? "https://codomain-test:26443" : "https://codomain.example.test"}/mcp/uploads/${started.uploadId}/files/${file.fileId}`,
    );
    assert.equal(
      (await call("upload_finalize", { upload_id: started.uploadId }))
        .content[0].text,
      "incomplete",
    );
    const transferUrl = `http://127.0.0.1:${process.env.MCP_TEST_CADDY === "1" ? 26443 : 26442}/mcp/uploads/${started.uploadId}/files/${file.fileId}`;
    assert.equal(
      (
        await call("upload_start", {
          ...input,
          site_id: foreign,
          request_key: "foreign",
        })
      ).content[0].text,
      "forbidden",
    );
    await client.query(
      "UPDATE mcp_credentials SET state='Revoked' WHERE id=$1",
      [issuedId],
    );
    assert.equal(
      (
        await fetch(transferUrl, {
          method: "PUT",
          body: content,
          headers: auth,
        })
      ).status,
      401,
    );
    await client.query(
      "UPDATE mcp_credentials SET state='Active' WHERE id=$1",
      [issuedId],
    );
    assert.equal(
      (
        await fetch(transferUrl, {
          method: "PUT",
          body: content,
          headers: { "content-type": "application/json" },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await fetch(transferUrl, {
          method: "PUT",
          body: "wrong",
          headers: auth,
        })
      ).status,
      400,
    );
    assert.equal(
      (await call("upload_finalize", { upload_id: started.uploadId }))
        .content[0].text,
      "incomplete",
    );
    assert.equal(
      (
        await fetch(transferUrl, {
          method: "PUT",
          body: content,
          headers: { ...auth, "content-type": "application/json" },
        })
      ).status,
      204,
    );
    assert.deepEqual(
      readFileSync(join(quarantine, `${started.uploadId}-${file.fileId}`)),
      content,
    );
    await client.query(
      `CREATE FUNCTION fail_transfer_observation_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='upload_transfer' AND NEW.outcome='success' THEN RAISE EXCEPTION 'test observation failure'; END IF; RETURN NEW; END $$`,
    );
    await client.query(
      "CREATE TRIGGER fail_transfer_observation_test BEFORE INSERT ON customer_activity_observations FOR EACH ROW EXECUTE FUNCTION fail_transfer_observation_test()",
    );
    assert.equal(
      (
        await fetch(transferUrl, {
          method: "PUT",
          body: content,
          headers: auth,
        })
      ).status,
      204,
    );
    await client.query(
      "DROP TRIGGER fail_transfer_observation_test ON customer_activity_observations",
    );
    await client.query("DROP FUNCTION fail_transfer_observation_test()");

    const secondEnv = {
      ...env,
      PUBLIC_ORIGIN: "https://codomain.example.test",
      QUARANTINE_ROOT: quarantine,
      MCP_PORT: "26444",
      MCP_LISTEN_HOST: "127.0.0.1",
    };
    const startSecond = async () => {
      mcpSecond = spawn("node", ["build/mcp.js"], {
        env: secondEnv,
        stdio: "ignore",
      });
      for (let i = 0; i < 100; i++) {
        try {
          if ((await fetch("http://127.0.0.1:26444/health")).ok) return;
        } catch {}
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error("second MCP instance did not start");
    };
    await startSecond();
    let secondClient = new McpClient({
      name: "second-client",
      version: "1.0.0",
    });
    await secondClient.connect(
      new StreamableHTTPClientTransport(new URL("http://127.0.0.1:26444/mcp"), {
        requestInit: { headers: auth },
      }),
    );
    const done = JSON.parse(
      (
        await secondClient.callTool({
          name: "upload_finalize",
          arguments: { upload_id: started.uploadId },
        })
      ).content[0].text,
    );
    assert.ok(done.operationId);
    assert.deepEqual(
      JSON.parse(
        (await call("upload_finalize", { upload_id: started.uploadId }))
          .content[0].text,
      ),
      done,
    );
    assert.equal(
      JSON.parse((await call("upload_start", input)).content[0].text).uploadId,
      started.uploadId,
    );
    // Exercise the actual MCP-to-dashboard approval boundary on PostgreSQL.
    await client.query(
      "UPDATE product_settings SET integer_value=6 WHERE key='platform_subdomain_allowance'",
    );
    const [publicationDomain] = (
      await client.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'publication.sites.example.test','platform','Active') RETURNING id",
        [account, own],
      )
    ).rows;
    assert.equal(
      (
        await call("publication_request", {
          site_id: own,
          operation_id: done.operationId,
          request_key: "not-ready",
        })
      ).content[0].text,
      "not_found",
    );
    assert.equal(
      (
        await call("publication_request", {
          site_id: foreign,
          operation_id: done.operationId,
          request_key: "foreign-publication",
        })
      ).content[0].text,
      "not_found",
    );
    await client.query(
      "UPDATE upload_operations SET state='Ready' WHERE id=$1",
      [done.operationId],
    );
    const [publicationArtifact] = (
      await client.query(
        "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',$2::jsonb) RETURNING id",
        [
          done.operationId,
          JSON.stringify([
            {
              path: "index.html",
              fileId: "1",
              size: 5,
              sha256: "a".repeat(64),
            },
          ]),
        ],
      )
    ).rows;
    mkdirSync(join(quarantine, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"));
    writeFileSync(
      join(quarantine, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "1"),
      "hello",
    );
    const requested = JSON.parse(
      (
        await call("publication_request", {
          site_id: own,
          operation_id: done.operationId,
          request_key: "publication-request",
        })
      ).content[0].text,
    );
    assert.equal(
      requested.dashboardUrl,
      `https://codomain.example.test/approvals/${requested.approvalId}`,
    );
    assert.deepEqual(
      JSON.parse(
        (
          await call("publication_request", {
            site_id: own,
            operation_id: done.operationId,
            request_key: "publication-request",
          })
        ).content[0].text,
      ),
      requested,
    );
    assert.equal(
      (
        await call("publication_apply", {
          approval_id: requested.approvalId,
          site_id: own,
          operation_id: done.operationId,
        })
      ).content[0].text,
      "not_approved",
    );
    const approvalUrl = `http://127.0.0.1:26441/approvals/${requested.approvalId}`;
    assert.equal((await fetch(approvalUrl)).status, 403);
    const review = await fetch(approvalUrl, { headers: { cookie: session } });
    assert.equal(review.status, 200);
    assert.equal(review.headers.get("x-frame-options"), "DENY");
    assert.match(
      review.headers.get("content-security-policy"),
      /frame-ancestors/,
    );
    const reviewBody = await review.text();
    assert.match(reviewBody, /publication\.sites\.example\.test/);
    assert.match(reviewBody, new RegExp(`Artifact: ${publicationArtifact.id}`));
    assert.equal(
      (
        await client.query(
          "SELECT state FROM publication_approvals WHERE id=$1",
          [requested.approvalId],
        )
      ).rows[0].state,
      "Pending",
    );
    assert.equal(
      (
        await post(
          `/approvals/${requested.approvalId}/decision`,
          { decision: "Approved" },
          { cookie: session, origin: "https://wrong.example" },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(
          `/approvals/${requested.approvalId}/decision`,
          { decision: "Approved" },
          { cookie: session },
        )
      ).status,
      302,
    );
    const applied = JSON.parse(
      (
        await call("publication_apply", {
          approval_id: requested.approvalId,
          site_id: own,
          operation_id: done.operationId,
        })
      ).content[0].text,
    );
    assert.ok(applied.versionId);
    const versionList = await call("version_list", { site_id: own });
    assert.equal(versionList.isError, undefined);
    assert.ok(
      JSON.parse(versionList.content[0].text).some(
        (v) =>
          v.id === applied.versionId && v.operation_id === done.operationId,
      ),
    );
    assert.equal(
      (await call("version_list", { site_id: foreign })).isError,
      true,
    );
    assert.equal(
      (await call("version_list", { site_id: "999999999" })).isError,
      true,
    );
    assert.equal(
      (
        await call("version_remove", {
          site_id: own,
          version_id: applied.versionId,
        })
      ).isError,
      true,
    );
    assert.equal(
      (
        await call("version_remove", {
          site_id: foreign,
          version_id: applied.versionId,
        })
      ).isError,
      true,
    );
    assert.equal(
      (await call("version_remove", { site_id: own, version_id: "999999999" }))
        .isError,
      true,
    );
    const [removableVersion] = (
      await client.query(
        "INSERT INTO site_versions(site_id,artifact_id) VALUES ($1,$2) RETURNING id",
        [own, publicationArtifact.id],
      )
    ).rows;
    assert.equal(
      (
        await call("version_remove", {
          site_id: own,
          version_id: removableVersion.id,
        })
      ).isError,
      undefined,
    );
    assert.equal(
      (
        await call("version_remove", {
          site_id: own,
          version_id: removableVersion.id,
        })
      ).isError,
      undefined,
    );
    const replayRows = await client.query(
      "SELECT outcome,resource_id::text FROM customer_activity_observations WHERE account_id=$1 AND action='version_remove' AND outcome='replayed' AND resource_id=$2",
      [account, removableVersion.id],
    );
    assert.equal(replayRows.rows.length, 1);
    await client.query(
      `CREATE FUNCTION fail_activity_replay_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='version_remove' AND NEW.outcome='replayed' THEN RAISE EXCEPTION 'test observation failure'; END IF; RETURN NEW; END $$`,
    );
    await client.query(
      "CREATE TRIGGER fail_activity_replay_test BEFORE INSERT ON customer_activity_observations FOR EACH ROW EXECUTE FUNCTION fail_activity_replay_test()",
    );
    const replayAfterObservationFailure = await call("version_remove", {
      site_id: own,
      version_id: removableVersion.id,
    });
    assert.equal(replayAfterObservationFailure.isError, undefined);
    assert.deepEqual(
      JSON.parse(replayAfterObservationFailure.content[0].text),
      { removed: true },
    );
    await client.query(
      "DROP TRIGGER fail_activity_replay_test ON customer_activity_observations",
    );
    await client.query("DROP FUNCTION fail_activity_replay_test()");
    assert.equal(
      Number(
        (
          await client.query(
            "SELECT count(*) FROM customer_activity_observations WHERE account_id=$1 AND action='version_remove' AND outcome='replayed' AND resource_id=$2",
            [account, removableVersion.id],
          )
        ).rows[0].count,
      ),
      1,
    );
    assert.equal(
      (
        await client.query(
          "SELECT removal_source FROM site_versions WHERE id=$1",
          [removableVersion.id],
        )
      ).rows[0].removal_source,
      "mcp",
    );
    assert.deepEqual(
      JSON.parse(
        (
          await call("publication_apply", {
            approval_id: requested.approvalId,
            site_id: own,
            operation_id: done.operationId,
          })
        ).content[0].text,
      ),
      applied,
    );
    assert.deepEqual(
      (
        await client.query(
          "SELECT previous_state,new_state,source FROM approval_history WHERE approval_id=$1 ORDER BY id",
          [requested.approvalId],
        )
      ).rows,
      [
        { previous_state: null, new_state: "Pending", source: "mcp" },
        {
          previous_state: "Pending",
          new_state: "Approved",
          source: "dashboard",
        },
        { previous_state: "Approved", new_state: "Consumed", source: "mcp" },
      ],
    );
    assert.equal(
      (
        await client.query(
          "SELECT state FROM publications WHERE domain_id=$1",
          [publicationDomain.id],
        )
      ).rows[0].state,
      "Online",
    );

    const rollbackRequest = JSON.parse(
      (
        await call("publication_request", {
          site_id: own,
          operation_id: done.operationId,
          request_key: "rollback-ui",
          action: "Rollback",
          target_version_id: applied.versionId,
        })
      ).content[0].text,
    );
    const rollbackReview = await fetch(
      `http://127.0.0.1:26441/approvals/${rollbackRequest.approvalId}`,
      { headers: { cookie: session } },
    );
    const rollbackBody = await rollbackReview.text();
    assert.match(rollbackBody, /Action: Rollback/);
    assert.match(
      rollbackBody,
      new RegExp(`Target version: ${applied.versionId}`),
    );
    assert.equal(
      (
        await post(
          `/approvals/${rollbackRequest.approvalId}/decision`,
          { decision: "Approved" },
          { cookie: session },
        )
      ).status,
      302,
    );
    assert.deepEqual(
      JSON.parse(
        (
          await call("publication_apply", {
            approval_id: rollbackRequest.approvalId,
            site_id: own,
            operation_id: done.operationId,
            action: "Rollback",
            target_version_id: applied.versionId,
          })
        ).content[0].text,
      ),
      applied,
    );
    const rollbackActivity = await (
      await fetch("http://127.0.0.1:26441/activity", {
        headers: { cookie: session },
      })
    ).text();
    assert.match(rollbackActivity, /mcp: rolled_back — Online/);
    assert.match(rollbackActivity, /mcp: published — Online/);
    const [neverPublished] = (
      await client.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'never.sites.example.test','platform','Active') RETURNING id",
        [account, own],
      )
    ).rows;
    const stale = JSON.parse(
      (
        await call("publication_request", {
          site_id: own,
          operation_id: done.operationId,
          request_key: "stale-ui",
          action: "Rollback",
          target_version_id: applied.versionId,
        })
      ).content[0].text,
    );
    assert.equal(
      (
        await post(
          `/approvals/${stale.approvalId}/decision`,
          { decision: "Approved" },
          { cookie: session },
        )
      ).status,
      302,
    );
    const sibling = (
      await client.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'sibling-f010.sites.example.test','platform','Active') RETURNING id",
        [account, own],
      )
    ).rows[0];
    await client.query(
      "INSERT INTO publications(domain_id,site_id,state) VALUES ($1,$2,'Online')",
      [sibling.id, own],
    );
    await client.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [
      account,
    ]);
    assert.equal(
      (
        await fetch(`http://127.0.0.1:26441/sites/${own}`, {
          headers: { cookie: session },
        })
      ).status,
      200,
    );
    assert.equal(
      (await post("/credentials/issue", {}, { cookie: session })).status,
      403,
    );
    assert.equal(
      (await post(`/credentials/${issuedId}/revoke`, {}, { cookie: session }))
        .status,
      403,
    );
    assert.equal(
      (
        await post(
          "/subdomains/allocate",
          { label: "inactive-f010" },
          { cookie: session },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(
          "/previews/issue",
          { artifact_id: publicationArtifact.id },
          { cookie: session },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(
          `/approvals/${stale.approvalId}/decision`,
          { decision: "Approved" },
          { cookie: session },
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await post(
          `/sites/${own}/versions/${applied.versionId}/remove`,
          {},
          { cookie: session },
        )
      ).status,
      403,
    );
    await assert.rejects(() => mcpClient.listTools());
    const live = (host) =>
      new Promise((resolve, reject) => {
        require("node:http")
          .get(
            { host: "127.0.0.1", port: 26449, path: "/", headers: { host } },
            (res) => {
              const chunks = [];
              res.on("data", (chunk) => chunks.push(chunk));
              res.on("end", () =>
                resolve({
                  status: res.statusCode,
                  body: Buffer.concat(chunks),
                }),
              );
            },
          )
          .on("error", reject);
      });
    const liveRecord = await client.query(
      "SELECT sa.storage_key FROM domains d JOIN sites s ON s.id=d.site_id AND s.account_id=d.account_id JOIN publications p ON p.domain_id=d.id AND p.site_id=s.id AND p.state='Online' JOIN site_versions v ON v.id=s.current_version_id AND v.site_id=s.id JOIN sealed_artifacts sa ON sa.id=v.artifact_id JOIN upload_operations o ON o.id=sa.operation_id AND o.state='Ready' JOIN upload_sessions u ON u.id=o.upload_id AND u.site_id=s.id AND u.account_id=s.account_id WHERE d.hostname=$1 AND d.source='platform' AND d.state='Active'",
      ["sibling-f010.sites.example.test"],
    );
    assert.equal(liveRecord.rows.length, 1);
    assert.equal(
      liveRecord.rows[0].storage_key,
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    );
    assert.equal(
      readFileSync(
        join(quarantine, liveRecord.rows[0].storage_key, "1"),
      ).toString(),
      "hello",
    );
    const siblingBefore = (await live("sibling-f010.sites.example.test")).body;
    assert.equal(Buffer.from(siblingBefore).toString(), "hello");
    assert.equal(
      (
        await post(
          `/publications/${publicationDomain.id}/offline`,
          {},
          { cookie: session, origin: "https://wrong.example" },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(
          `/publications/${publicationDomain.id}/offline`,
          {},
          { cookie: session },
        )
      ).status,
      302,
    );
    assert.equal(
      (
        await client.query(
          "SELECT state FROM publications WHERE domain_id=$1",
          [publicationDomain.id],
        )
      ).rows[0].state,
      "Offline",
    );
    assert.equal(
      (
        await client.query(
          "SELECT state FROM publications WHERE domain_id=$1",
          [sibling.id],
        )
      ).rows[0].state,
      "Online",
    );
    assert.equal(
      (
        await client.query("SELECT current_version_id FROM sites WHERE id=$1", [
          own,
        ])
      ).rows[0].current_version_id,
      applied.versionId,
    );
    assert.equal((await live("publication.sites.example.test")).status, 404);
    const siblingAfter = (await live("sibling-f010.sites.example.test")).body;
    assert.ok(Buffer.from(siblingBefore).equals(Buffer.from(siblingAfter)));
    await client.query("UPDATE accounts SET status='Active' WHERE id=$1", [
      account,
    ]);
    await client.query("DELETE FROM publications WHERE domain_id=$1", [
      sibling.id,
    ]);
    await client.query("DELETE FROM domains WHERE id=$1", [sibling.id]);
    const [emptySite] = (
      await client.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'never live') RETURNING id",
        [account],
      )
    ).rows;
    const [emptyDomain] = (
      await client.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'empty.sites.example.test','platform','Active') RETURNING id",
        [account, emptySite.id],
      )
    ).rows;
    const historyCount = Number(
      (await client.query("SELECT count(*) FROM publication_history")).rows[0]
        .count,
    );
    assert.equal(
      (
        await post(
          `/publications/${publicationDomain.id}/offline`,
          {},
          { cookie: session },
        )
      ).status,
      302,
    );
    assert.equal(
      (
        await post(
          `/publications/${neverPublished.id}/offline`,
          {},
          { cookie: session },
        )
      ).status,
      302,
    );
    assert.equal(
      Number(
        (await client.query("SELECT count(*) FROM publication_history")).rows[0]
          .count,
      ),
      historyCount,
    );
    assert.equal(
      Number(
        (
          await client.query(
            "SELECT count(*) FROM publications WHERE domain_id=$1",
            [neverPublished.id],
          )
        ).rows[0].count,
      ),
      0,
    );
    assert.equal(
      (
        await post(
          `/publications/${emptyDomain.id}/offline`,
          {},
          { cookie: session },
        )
      ).status,
      302,
    );
    assert.equal(
      Number(
        (await client.query("SELECT count(*) FROM publication_history")).rows[0]
          .count,
      ),
      historyCount,
    );
    await client.query("DELETE FROM domains WHERE id=$1", [emptyDomain.id]);
    await client.query("DELETE FROM sites WHERE id=$1", [emptySite.id]);
    const staleArgs = {
      approval_id: stale.approvalId,
      site_id: own,
      operation_id: done.operationId,
      action: "Rollback",
      target_version_id: applied.versionId,
    };
    const failure = await call("publication_apply", staleArgs);
    assert.equal(failure.isError, true);
    assert.equal(failure.content[0].text, "binding_changed");
    assert.deepEqual(await call("publication_apply", staleArgs), failure);
    assert.equal(
      Number(
        (
          await client.query(
            "SELECT count(*) FROM publication_failures WHERE approval_id=$1",
            [stale.approvalId],
          )
        ).rows[0].count,
      ),
      1,
    );
    const failureActivity = await (
      await fetch("http://127.0.0.1:26441/activity", {
        headers: { cookie: session },
      })
    ).text();
    assert.match(
      failureActivity,
      new RegExp(
        `mcp: rollback_apply — failed \\(approval ${stale.approvalId}\\)`,
      ),
    );
    const scopedObservations = await client.query(
      "SELECT action,outcome,resource_type,resource_id::text FROM customer_activity_observations WHERE account_id=$1 AND action IN ('version_list','upload_transfer','upload_start','upload_finalize','publication_request','publication_apply','publication_offline')",
      [account],
    );
    assert.ok(
      scopedObservations.rows.some(
        (x) =>
          x.action === "version_list" &&
          x.outcome === "success" &&
          x.resource_type === "site" &&
          x.resource_id === own,
      ),
    );
    assert.ok(
      scopedObservations.rows.some(
        (x) =>
          x.action === "upload_transfer" &&
          x.outcome === "success" &&
          x.resource_type === "upload" &&
          x.resource_id === started.uploadId,
      ),
    );
    assert.ok(
      scopedObservations.rows
        .filter((x) => x.outcome === "denied" || x.outcome === "failed")
        .every((x) => x.resource_id === null),
    );
    for (const [action, type, id] of [
      ["upload_start", "upload", started.uploadId],
      ["upload_finalize", "operation", done.operationId],
      ["publication_request", "approval", requested.approvalId],
      ["publication_apply", "approval", requested.approvalId],
      ["publication_offline", "domain", publicationDomain.id],
    ]) {
      assert.ok(
        scopedObservations.rows.some(
          (x) =>
            x.action === action &&
            x.outcome === "replayed" &&
            x.resource_type === type &&
            x.resource_id === id,
        ),
        `${action} replay resource`,
      );
    }

    const { activityPage } = require("../build/activity");
    const pageDb = {
      query: async (sql, params) => (await client.query(sql, params)).rows,
    };
    let activityCursor;
    const allActivity = [];
    do {
      const page = await activityPage(pageDb, account, activityCursor);
      allActivity.push(...page.items);
      activityCursor = page.next;
    } while (activityCursor);
    for (const [action, type, id] of [
      ["version_list", "site", own],
      ["upload_transfer", "upload", started.uploadId],
      ["upload_start", "upload", started.uploadId],
      ["upload_finalize", "operation", done.operationId],
      ["publication_request", "approval", requested.approvalId],
      ["publication_apply", "approval", requested.approvalId],
      ["publication_offline", "domain", publicationDomain.id],
    ]) {
      assert.ok(
        allActivity.some(
          (x) =>
            x.action === action &&
            x.resource_type === type &&
            x.resource_id === id,
        ),
        `${action} projected owned resource`,
      );
    }
    await client.query("DELETE FROM domains WHERE id=$1", [neverPublished.id]);
    await secondClient.close();
    mcpSecond.kill();
    await new Promise((resolve) => mcpSecond.on("exit", resolve));
    await startSecond();
    secondClient = new McpClient({
      name: "restarted-client",
      version: "1.0.0",
    });
    await secondClient.connect(
      new StreamableHTTPClientTransport(new URL("http://127.0.0.1:26444/mcp"), {
        requestInit: { headers: auth },
      }),
    );
    const restartResult = JSON.parse(
      (await secondClient.callTool({ name: "upload_start", arguments: input }))
        .content[0].text,
    );
    assert.equal(restartResult.operationId, done.operationId);
    assert.equal(
      Number(
        (
          await client.query(
            "SELECT count(*) FROM upload_operations WHERE upload_id=$1",
            [started.uploadId],
          )
        ).rows[0].count,
      ),
      1,
    );
    assert.equal(
      Number(
        (
          await client.query(
            "SELECT count(*) FROM upload_jobs WHERE operation_id=$1",
            [done.operationId],
          )
        ).rows[0].count,
      ),
      1,
    );
    assert.deepEqual(
      readFileSync(join(quarantine, `${started.uploadId}-${file.fileId}`)),
      content,
    );
    await secondClient.close();
    assert.equal(
      JSON.parse((await call("upload_start", input)).content[0].text)
        .operationId,
      done.operationId,
    );
    assert.equal(
      (
        await call("upload_start", {
          ...input,
          files: [{ ...input.files[0], path: "other" }],
        })
      ).content[0].text,
      "conflict",
    );
    if (process.env.CODOMAIN_TEST_CODEX === "1") {
      const codexHome = mkdtempSync(join(process.cwd(), ".codomain-codex-"));
      const caddyName = `codomain-f004-t8-${process.pid}`;
      const networkName = `${caddyName}-network`;
      try {
        execFileSync(
          "openssl",
          [
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            join(codexHome, "ca-key.pem"),
            "-out",
            join(codexHome, "ca.pem"),
            "-days",
            "1",
            "-subj",
            "/CN=127.0.0.1",
            "-addext",
            "subjectAltName=IP:127.0.0.1,DNS:codomain-test",
            "-addext",
            "basicConstraints=critical,CA:TRUE",
          ],
          { stdio: "ignore" },
        );
        execFileSync(
          "openssl",
          [
            "req",
            "-new",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            join(codexHome, "key.pem"),
            "-out",
            join(codexHome, "server.csr"),
            "-subj",
            "/CN=codomain-test",
          ],
          { stdio: "ignore" },
        );
        writeFileSync(
          join(codexHome, "extensions.cnf"),
          "subjectAltName=IP:127.0.0.1,DNS:codomain-test\nbasicConstraints=critical,CA:FALSE\nextendedKeyUsage=serverAuth\n",
        );
        execFileSync(
          "openssl",
          [
            "x509",
            "-req",
            "-in",
            join(codexHome, "server.csr"),
            "-CA",
            join(codexHome, "ca.pem"),
            "-CAkey",
            join(codexHome, "ca-key.pem"),
            "-CAcreateserial",
            "-out",
            join(codexHome, "cert.pem"),
            "-days",
            "1",
            "-extfile",
            join(codexHome, "extensions.cnf"),
          ],
          { stdio: "ignore" },
        );
        writeFileSync(
          join(codexHome, "Caddyfile"),
          `:26443 {\n tls /tls/cert.pem /tls/key.pem\n reverse_proxy host.docker.internal:26442\n}\n`,
        );
        execFileSync("docker", ["network", "create", networkName], {
          stdio: "ignore",
        });
        execFileSync(
          "docker",
          [
            "run",
            "-d",
            "--rm",
            "--name",
            caddyName,
            "-p",
            "127.0.0.1:26443:26443",
            "--network",
            networkName,
            "--network-alias",
            "codomain-test",
            "-v",
            `${codexHome}:/tls:ro`,
            "caddy:2.10.2-alpine",
            "caddy",
            "run",
            "--config",
            "/tls/Caddyfile",
          ],
          { stdio: "ignore" },
        );
        const ca = readFileSync(join(codexHome, "ca.pem"));
        const httpsRequest = (url, options = {}, body) =>
          new Promise((resolve, reject) => {
            const req = require("node:https").request(
              url,
              {
                ...options,
                ca,
                lookup: (_host, opts, cb) =>
                  opts.all
                    ? cb(null, [{ address: "127.0.0.1", family: 4 }])
                    : cb(null, "127.0.0.1", 4),
              },
              (res) => {
                res.resume();
                resolve(res.statusCode);
              },
            );
            req.on("error", reject);
            req.end(body);
          });
        let ready = false;
        for (let i = 0; i < 100; i++) {
          try {
            if (
              (await httpsRequest("https://127.0.0.1:26443/health")) === 200
            ) {
              ready = true;
              break;
            }
          } catch {}
          await new Promise((r) => setTimeout(r, 100));
        }
        assert.ok(ready, "Caddy HTTPS did not become ready");
        writeFileSync(
          join(codexHome, "config.toml"),
          `[mcp_servers.codomain]\nurl = "https://codomain-test:26443/mcp"\nbearer_token_env_var = "CODOMAIN_TEST_TOKEN"\n`,
        );
        const codex = spawn(
          "docker",
          [
            "run",
            "--rm",
            "-i",
            "--network",
            networkName,
            "--name",
            `${caddyName}-codex`,
            "-v",
            `${codexHome}:/test`,
            "-v",
            `${process.env.CODOMAIN_CODEX_LINUX_BIN}:/codex:ro`,
            "-v",
            `${codexHome}/ca.pem:/etc/ssl/certs/ca-certificates.crt:ro`,
            "-e",
            "CODOMAIN_TEST_TOKEN",
            "-e",
            "HOME=/test",
            "-e",
            "CODEX_HOME=/test",
            "-e",
            "SSL_CERT_FILE=/test/ca.pem",
            "node:22.14.0-alpine",
            "/codex/codex",
            "app-server",
          ],
          {
            env: {
              PATH: process.env.PATH,
              HOME: codexHome,
              DOCKER_HOST: process.env.CODOMAIN_TEST_DOCKER_HOST,
              CODOMAIN_TEST_TOKEN: issuedToken,
            },
            stdio: ["pipe", "pipe", "ignore"],
          },
        );
        const readline = require("node:readline");
        const lines = readline.createInterface({ input: codex.stdout });
        const pending = new Map();
        lines.on("line", (line) => {
          const message = JSON.parse(line);
          if (message.id && pending.has(message.id)) {
            pending.get(message.id)(message);
            pending.delete(message.id);
          }
        });
        let seq = 0;
        const rpc = (method, params) =>
          new Promise((resolve, reject) => {
            const id = ++seq;
            const timeout = setTimeout(
              () => reject(new Error(`Timeout: ${method}`)),
              20000,
            );
            pending.set(id, (result) => {
              clearTimeout(timeout);
              resolve(result);
            });
            codex.stdin.write(JSON.stringify({ id, method, params }) + "\n");
          });
        try {
          const initialized = await rpc("initialize", {
            clientInfo: { name: "codomain-test", version: "1" },
            capabilities: { experimentalApi: true },
          });
          assert.ok(initialized.result, JSON.stringify(initialized));
          codex.stdin.write(JSON.stringify({ method: "initialized" }) + "\n");
          const thread = await rpc("thread/start", {
            cwd: "/test",
            ephemeral: true,
          });
          assert.ok(thread.result, JSON.stringify(thread));
          const result = await rpc("mcpServer/tool/call", {
            threadId: thread.result.thread.id,
            server: "codomain",
            tool: "upload_start",
            arguments: { ...input, request_key: "codex-client" },
          });
          assert.ok(result.result, JSON.stringify(result));
          const codexStart = JSON.parse(result.result.content[0].text);
          const codexFile = codexStart.files[0];
          assert.equal(
            codexFile.url,
            `https://codomain-test:26443/mcp/uploads/${codexStart.uploadId}/files/${codexFile.fileId}`,
          );
          assert.equal(
            await httpsRequest(
              codexFile.url,
              { method: "PUT", headers: auth },
              content,
            ),
            204,
          );
          const finalized = await rpc("mcpServer/tool/call", {
            threadId: thread.result.thread.id,
            server: "codomain",
            tool: "upload_finalize",
            arguments: { upload_id: codexStart.uploadId },
          });
          assert.ok(JSON.parse(finalized.result.content[0].text).operationId);
        } finally {
          codex.kill();
          lines.close();
          try {
            execFileSync("docker", ["kill", `${caddyName}-codex`], {
              stdio: "ignore",
            });
          } catch {}
        }
      } finally {
        try {
          execFileSync("docker", ["kill", caddyName], { stdio: "ignore" });
        } catch {}
        try {
          execFileSync("docker", ["network", "rm", networkName], {
            stdio: "ignore",
          });
        } catch {}
        rmSync(codexHome, { recursive: true, force: true });
      }
    }
    const check = await call("subdomain_check", { label: "chosen" });
    assert.deepEqual(JSON.parse(check.content[0].text), {
      hostname: "chosen.sites.example.test",
      available: true,
      advisory_allowance: 5,
    });
    const suggested = JSON.parse(
      (await call("subdomain_suggest")).content[0].text,
    );
    assert.match(suggested.hostname, /^site-[a-f0-9]+\.sites\.example\.test$/);
    assert.match(
      await (
        await post(
          "/subdomains/check",
          { label: "chosen" },
          { cookie: session },
        )
      ).text(),
      /Available/,
    );
    assert.match(
      await (await post("/subdomains/suggest", {}, { cookie: session })).text(),
      /Suggestion:/,
    );
    const siteForm = await (
      await fetch("http://127.0.0.1:26441/subdomains", {
        headers: { cookie: session },
      })
    ).text();
    assert.match(siteForm, /Create a new site/);
    assert.ok(siteForm.includes(`own (site ${own})`));
    assert.doesNotMatch(siteForm, /foreign/);
    const selectedForm = await (
      await post(
        "/subdomains/check",
        { label: "chosen", site_id: own },
        { cookie: session },
      )
    ).text();
    assert.match(selectedForm, new RegExp(`value="${own}" selected`));
    const siteCount = async () =>
      (
        await client.query(
          "SELECT count(*)::int AS n FROM sites WHERE account_id=$1",
          [account],
        )
      ).rows[0].n;
    const beforeSites = await siteCount();
    await client.query(
      "UPDATE sessions SET expires_at=now()-interval '1 second' WHERE account_id=$1",
      [account],
    );
    assert.equal(
      (
        await post(
          "/subdomains/allocate",
          { label: "expired-attempt", site_id: own },
          { cookie: session },
        )
      ).status,
      403,
    );
    await client.query(
      "UPDATE sessions SET expires_at=now()+interval '1 hour' WHERE account_id=$1",
      [account],
    );
    const foreignAttempt = await post(
      "/subdomains/allocate",
      { label: "foreign-attempt", site_id: foreign },
      { cookie: session },
    );
    assert.equal(foreignAttempt.status, 400);
    assert.match(await foreignAttempt.text(), /site_not_found/);
    assert.equal(
      (
        await post(
          "/subdomains/allocate",
          { label: "invalid-attempt", site_id: "not-an-id" },
          { cookie: session },
        )
      ).status,
      400,
    );
    assert.equal(await siteCount(), beforeSites);
    assert.equal(
      (
        await client.query(
          "SELECT count(*)::int AS n FROM domains WHERE hostname IN ('foreign-attempt.sites.example.test','invalid-attempt.sites.example.test')",
        )
      ).rows[0].n,
      0,
    );
    const existingAllocation = await post(
      "/subdomains/allocate",
      { label: "existing", site_id: own },
      { cookie: session },
    );
    assert.equal(existingAllocation.status, 201);
    assert.equal(
      (
        await client.query(
          "SELECT site_id FROM domains WHERE hostname='existing.sites.example.test'",
        )
      ).rows[0].site_id,
      own,
    );
    assert.equal(await siteCount(), beforeSites);
    const allocated = await post(
      "/subdomains/allocate",
      { label: "chosen" },
      { cookie: session },
    );
    assert.match(await allocated.text(), /Allocated chosen.sites.example.test/);
    assert.equal((await fetch("http://127.0.0.1:26441/health")).status, 200);
    assert.equal(
      (
        await fetch(
          "http://127.0.0.1:26448/tls/permission?domain=chosen.sites.example.test",
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(
          "http://127.0.0.1:26448/tls/permission?domain=missing.sites.example.test",
        )
      ).status,
      403,
    );
    const newSite = (
      await client.query(
        "SELECT d.site_id,s.account_id FROM domains d JOIN sites s ON s.id=d.site_id WHERE d.hostname='chosen.sites.example.test'",
      )
    ).rows[0];
    assert.equal(newSite.account_id, account);
    assert.notEqual(newSite.site_id, own);
    assert.equal(await siteCount(), beforeSites + 1);
    assert.equal(
      JSON.parse(
        (await call("subdomain_check", { label: "chosen" })).content[0].text,
      ).available,
      false,
    );
    assert.equal(
      (await call("subdomain_allocate", { label: "chosen" })).content[0].text,
      "unavailable",
    );
    const other = JSON.parse(
      (await call("subdomain_allocate", { label: "other" })).content[0].text,
    );
    assert.equal(other.hostname, "other.sites.example.test");
    assert.equal(
      (await call("subdomain_allocate", { label: "www" })).content[0].text,
      "reserved",
    );
    assert.equal(
      (
        await post(
          "/subdomains/allocate",
          { label: "blocked" },
          { cookie: session, origin: "http://evil.test" },
        )
      ).status,
      403,
    );
    await call("subdomain_allocate", { label: "third" });
    const [webRace, mcpRace] = await Promise.all([
      post(
        "/subdomains/allocate",
        { label: "web-race", site_id: own },
        { cookie: session },
      ),
      call("subdomain_allocate", { label: "mcp-race" }),
    ]);
    assert.equal(Number(webRace.status === 201) + Number(!mcpRace.isError), 1);
    assert.equal(
      (
        await client.query(
          "SELECT count(*)::int AS n FROM domains WHERE account_id=$1",
          [account],
        )
      ).rows[0].n,
      6,
    );
    const raceDomain = (
      await client.query(
        "SELECT site_id FROM domains WHERE hostname='web-race.sites.example.test'",
      )
    ).rows[0];
    if (raceDomain) assert.equal(raceDomain.site_id, own);
    const siteCountAfterRace = await siteCount();
    const quotaAttempt = await post(
      "/subdomains/allocate",
      { label: "quota-attempt", site_id: own },
      { cookie: session },
    );
    assert.equal(quotaAttempt.status, 400);
    assert.match(await quotaAttempt.text(), /quota/);
    assert.equal(await siteCount(), siteCountAfterRace);
    const read = await mcpClient.callTool({
      name: "site_read",
      arguments: { site_id: own },
    });
    assert.match(read.content[0].text, /own/);
    const denied = await mcpClient.callTool({
      name: "site_read",
      arguments: { site_id: foreign },
    });
    assert.equal(denied.isError, true);
    assert.equal(
      await connectionCount(),
      process.env.CODOMAIN_TEST_CODEX === "1" ? 4 : 3,
    );
    const siteEvents = await client.query(
      "SELECT outcome,resource_id::text AS resource FROM customer_activity_observations WHERE credential_id=$1 AND action='site_read' ORDER BY id",
      [issuedId],
    );
    assert.deepEqual(siteEvents.rows, [
      { outcome: "success", resource: own },
      { outcome: "denied", resource: null },
    ]);
    const activityCount = async () =>
      Number(
        (
          await client.query(
            "SELECT count(*) FROM customer_activity_observations WHERE account_id=$1",
            [account],
          )
        ).rows[0].count,
      );
    const beforeActivity = await activityCount();
    const activityResponse = await fetch("http://127.0.0.1:26441/activity", {
      headers: { cookie: session },
    });
    assert.equal(activityResponse.status, 200);
    assert.match(activityResponse.headers.get("cache-control"), /no-store/);
    const activityBody = await activityResponse.text();
    assert.match(activityBody, /site_read/);
    assert.equal(activityBody.includes(issuedToken), false);
    assert.equal(activityBody.includes("long-password-123"), false);
    assert.doesNotMatch(activityBody, /https?:\/\/[^" ]*preview/);
    assert.doesNotMatch(activityBody, new RegExp(`site ${foreign}\\)`));
    assert.equal(await activityCount(), beforeActivity);
    await client.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [
      account,
    ]);
    const inactiveActivity = await fetch("http://127.0.0.1:26441/activity", {
      headers: { cookie: session },
    });
    assert.equal(inactiveActivity.status, 200);
    assert.match(inactiveActivity.headers.get("cache-control"), /no-store/);
    assert.equal(await activityCount(), beforeActivity);
    await assert.rejects(() => call("version_list", { site_id: own }));
    await assert.rejects(() =>
      call("version_remove", { site_id: own, version_id: applied.versionId }),
    );
    await assert.rejects(() => mcpClient.listTools());
    await client.query("UPDATE accounts SET status='Active' WHERE id=$1", [
      account,
    ]);
    assert.equal(
      (await post(`/credentials/${issuedId}/revoke`, {}, { cookie: session }))
        .status,
      302,
    );
    await assert.rejects(() => mcpClient.listTools());
    assert.equal(
      (await post(`/credentials/${issuedId}/activate`, {}, { cookie: session }))
        .status,
      403,
    );
    const credentialHistory = await client.query(
      "SELECT previous_state,new_state FROM credential_history WHERE credential_id=$1 ORDER BY id",
      [issuedId],
    );
    assert.deepEqual(credentialHistory.rows, [
      { previous_state: null, new_state: "Pending" },
      { previous_state: "Pending", new_state: "Active" },
      { previous_state: "Active", new_state: "Revoked" },
    ]);
    const activity = await client.query(
      "SELECT action,outcome FROM customer_activity_observations WHERE credential_id=$1",
      [issuedId],
    );
    assert.ok(activity.rows.some((x) => x.action === "connection"));
    assert.ok(
      activity.rows.some(
        (x) => x.action === "site_read" && x.outcome === "denied",
      ),
    );
    await mcpClient.close();
    const dashboard = () =>
      fetch("http://127.0.0.1:26441/dashboard", {
        headers: { cookie: session },
      });
    assert.match(await (await dashboard()).text(), /green[^>]*>● Active/);
    await client.query("UPDATE accounts SET status='Inactive'");
    assert.match(await (await dashboard()).text(), /red[^>]*>● Inactive/);
    await client.end();
  } finally {
    if (mcpSecond && mcpSecond.exitCode === null) {
      mcpSecond.kill();
      await Promise.race([
        new Promise((resolve) => mcpSecond.on("exit", resolve)),
        new Promise((resolve) =>
          setTimeout(() => {
            mcpSecond.kill("SIGKILL");
            resolve();
          }, 1000),
        ),
      ]);
    }
    if (caddy) {
      try {
        execFileSync("docker", ["stop", "codomain-f002-test-caddy"], {
          stdio: "ignore",
        });
      } catch {}
    }
    if (mcp && mcp.exitCode === null) {
      mcp.kill();
      await Promise.race([
        new Promise((resolve) => mcp.on("exit", resolve)),
        new Promise((resolve) =>
          setTimeout(() => {
            mcp.kill("SIGKILL");
            resolve();
          }, 1000),
        ),
      ]);
    }
    if (app && app.exitCode === null) {
      app.kill();
      await Promise.race([
        new Promise((resolve) => app.on("exit", resolve)),
        new Promise((resolve) =>
          setTimeout(() => {
            app.kill("SIGKILL");
            resolve();
          }, 1000),
        ),
      ]);
    }
    smtp.close();
    try {
      execFileSync("pg_ctl", ["-D", dir, "stop", "-m", "immediate"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
    rmSync(quarantine, { recursive: true, force: true });
  }
});
