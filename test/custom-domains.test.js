const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const {
  createCustomDomainRequest,
  verifyCustomDomainRequest,
  normalizeCustomHostname,
} = require("../build/custom-domains");
const { changeDomainStatus, accountUsage } = require("../build/administration");
const { activityPage } = require("../build/activity");

test("K1-K4 synthetic exact DNS proof and private concurrent allocation", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-f014-pg-"));
  process.env.DATABASE_URL = "postgres://localhost:25487/postgres";
  process.env.PLATFORM_BASE_DOMAIN = "platform.example";
  process.env.PREVIEW_BASE_DOMAIN = "preview.example";
  process.env.SERVICE_HOST = "app.example";
  let db, web, mcp, mcpClient;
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
        "-p 25487 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    const migrations = db.migrations;
    db.migrations = migrations.filter(
      (m) => !m.constructor.name.startsWith("ExistingCustomDomains"),
    );
    await db.runMigrations();
    const [legacy] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('legacy@example.test','hash','192.0.2.1',now()) RETURNING id",
    );
    const [legacySite] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'legacy') RETURNING id",
      [legacy.id],
    );
    const [legacyDomain] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'legacy.platform.example','platform','Active') RETURNING id",
      [legacy.id, legacySite.id],
    );
    await db.query(
      "INSERT INTO publications(domain_id,site_id,state) VALUES ($1,$2,'Online')",
      [legacyDomain.id, legacySite.id],
    );
    const [upload] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'legacy','hash','Accepted') RETURNING id",
      [legacy.id, legacySite.id],
    );
    const [op] = await db.query(
      "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
      [upload.id],
    );
    const [artifact] = await db.query(
      "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',$2::jsonb) RETURNING id",
      [op.id, JSON.stringify([{ path: "index.html", fileId: "1", size: 5 }])],
    );
    const [version] = await db.query(
      "INSERT INTO site_versions(site_id,artifact_id) VALUES ($1,$2) RETURNING id",
      [legacySite.id, artifact.id],
    );
    await db.query("UPDATE sites SET current_version_id=$2 WHERE id=$1", [
      legacySite.id,
      version.id,
    ]);
    mkdirSync(join(dir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"));
    writeFileSync(
      join(dir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "1"),
      "hello",
    );
    await db.query(
      "INSERT INTO publication_approvals(account_id,site_id,artifact_id,artifact_digest,action,domain_ids,request_key,expires_at,state) VALUES ($1,$2,$3,'digest','Publish',$4::jsonb,'legacy',now()+interval '1 hour','Approved')",
      [
        legacy.id,
        legacySite.id,
        artifact.id,
        JSON.stringify([legacyDomain.id]),
      ],
    );
    db.migrations = migrations;
    await db.runMigrations();
    assert.equal(
      (
        await db.query(
          "SELECT custom_domain_entitled FROM accounts WHERE id=$1",
          [legacy.id],
        )
      )[0].custom_domain_entitled,
      false,
    );
    const snapshot = async () =>
      (
        await db.query(
          "SELECT d.state,p.state AS publication,a.state AS approval,a.domain_ids,s.current_version_id FROM domains d JOIN sites s ON s.id=d.site_id JOIN publications p ON p.domain_id=d.id JOIN publication_approvals a ON a.site_id=d.site_id WHERE d.id=$1",
          [legacyDomain.id],
        )
      )[0];
    const baseline = await snapshot();
    const a = legacy.id;
    await db.query(
      "UPDATE accounts SET custom_domain_entitled=true WHERE id=$1",
      [a],
    );
    const [otherAccount] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at,custom_domain_entitled) VALUES ('b@example.test','hash','192.0.2.1',now(),true) RETURNING id",
    );
    const b = otherAccount.id;
    await db.query(
      "INSERT INTO sessions VALUES ('a',$1,now()+interval '1 hour'),('b',$2,now()+interval '1 hour')",
      [a, b],
    );
    const siteA = legacySite;
    const [siteB] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'b') RETURNING id",
      [b],
    );
    const raw = "a".repeat(64),
      token = "b".repeat(64);
    const hash = (x) => createHash("sha256").update(x).digest("hex");
    await db.query(
      "INSERT INTO sessions VALUES ($1,$2,now()+interval '1 hour')",
      [hash(raw), a],
    );
    await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active')",
      [a, hash(token)],
    );
    const env = {
      ...process.env,
      PUBLIC_ORIGIN: "http://localhost:25488",
      TRUSTED_PROXY_IP: "127.0.0.1",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "25490",
      SMTP_FROM: "test@example.test",
      PORT: "25488",
      CONTENT_ROOT: dir,
      QUARANTINE_ROOT: dir,
      PLATFORM_BASE_DOMAIN: "sites.example.com",
      SERVICE_HOST: "app.example.com",
      PREVIEW_BASE_DOMAIN: "preview.example.net",
      PREVIEW_LISTEN_HOST: "127.0.0.1",
      PREVIEW_PORT: "25493",
      LIVE_LISTEN_HOST: "127.0.0.1",
      LIVE_PORT: "25491",
      TLS_PERMISSION_HOST: "127.0.0.1",
      TLS_PERMISSION_PORT: "25492",
    };
    for (const name of ["TERMS", "RULES", "DISCLAIMERS"]) {
      env[`POLICY_${name}_VERSION`] = "v1";
      env[`POLICY_${name}_TEXT`] = "test";
    }
    web = spawn("node", ["build/main.js"], { env, stdio: "ignore" });
    mcp = spawn("node", ["build/mcp.js"], {
      env: {
        ...env,
        PUBLIC_ORIGIN: "https://example.test",
        MCP_PORT: "25489",
        MCP_LISTEN_HOST: "127.0.0.1",
      },
      stdio: "ignore",
    });
    for (const port of [25488, 25489]) {
      let ready = false;
      for (let i = 0; i < 100; i++) {
        try {
          await fetch(`http://127.0.0.1:${port}/health`);
          ready = true;
          break;
        } catch {
          await new Promise((r) => setTimeout(r, 50));
        }
      }
      assert.ok(ready, `service ${port} started`);
    }
    const live = () =>
      new Promise((resolve, reject) => {
        require("node:http")
          .get(
            {
              host: "127.0.0.1",
              port: 25491,
              path: "/",
              headers: { host: "legacy.platform.example" },
            },
            (res) => {
              let body = "";
              res.on("data", (chunk) => (body += chunk));
              res.on("end", () =>
                resolve({ status: res.statusCode, text: async () => body }),
              );
            },
          )
          .on("error", reject);
      });
    const rows = await db.query(
      "SELECT sa.storage_key,sa.manifest FROM domains d JOIN sites s ON s.id=d.site_id AND s.account_id=d.account_id JOIN publications p ON p.domain_id=d.id AND p.site_id=s.id AND p.state='Online' JOIN site_versions v ON v.id=s.current_version_id AND v.site_id=s.id JOIN sealed_artifacts sa ON sa.id=v.artifact_id JOIN upload_operations o ON o.id=sa.operation_id AND o.state='Ready' JOIN upload_sessions u ON u.id=o.upload_id AND u.site_id=s.id AND u.account_id=s.account_id WHERE d.hostname=$1 AND d.source='platform' AND d.state='Active'",
      ["legacy.platform.example"],
    );
    assert.equal(rows.length, 1);
    const beforeLive = await live();
    assert.equal(beforeLive.status, 200);
    assert.equal(await beforeLive.text(), "hello");
    const cookie = `__Host-session=${raw}`;
    const page = await fetch("http://127.0.0.1:25488/custom-domains", {
      headers: { cookie },
    });
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Connect an existing domain/);
    const post = (path, body, origin = "http://localhost:25488") =>
      fetch(`http://127.0.0.1:25488${path}`, {
        method: "POST",
        headers: {
          cookie,
          origin,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams(body),
      });
    assert.equal(
      (await post("/custom-domains/request", {}, "https://foreign.test"))
        .status,
      403,
    );
    const created = await post("/custom-domains/request", {
      site_id: String(siteA.id),
      hostname: "dashboard.customer.example",
      source: "custom_domain",
    });
    assert.equal(created.status, 201);
    assert.match(
      await created.text(),
      /_codomain-verification.dashboard.customer.example/,
    );
    const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
    const {
      StreamableHTTPClientTransport,
    } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
    mcpClient = new Client({ name: "f014-test", version: "1" });
    await mcpClient.connect(
      new StreamableHTTPClientTransport(new URL("http://127.0.0.1:25489/mcp"), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    const result = await mcpClient.callTool({
      name: "custom_domain_request",
      arguments: {
        site_id: String(siteA.id),
        hostname: "mcp.customer.example",
        source: "custom_subdomain",
        wildcard_routing: false,
      },
    });
    assert.ok(!result.isError);
    const request = JSON.parse(result.content[0].text);
    assert.equal(request.hostname, "mcp.customer.example");
    const verification = await mcpClient.callTool({
      name: "custom_domain_verify",
      arguments: { request_id: request.id },
    });
    assert.equal(
      JSON.parse(verification.content[0].text).verification,
      "unavailable",
    );
    const authA = { kind: "dashboard", sessionHash: "a" },
      authB = { kind: "dashboard", sessionHash: "b" };
    for (const input of [
      "*.customer.example",
      "https://customer.example",
      "192.0.2.1",
      "foo.platform.example",
      "preview.example",
      "app.example",
    ])
      assert.throws(() => normalizeCustomHostname(input));
    const input = {
      siteId: String(siteA.id),
      hostname: "Shop.Customer.Example.",
      source: "custom_subdomain",
      wildcardRouting: true,
    };
    await db.query(
      "UPDATE accounts SET custom_domain_entitled=false WHERE id=$1",
      [a],
    );
    await assert.rejects(
      () => createCustomDomainRequest(db, authA, input),
      (e) => e.code === "forbidden",
    );
    await db.query(
      "UPDATE accounts SET custom_domain_entitled=true WHERE id=$1",
      [a],
    );
    const one = await createCustomDomainRequest(db, authA, input);
    assert.equal(one.hostname, "shop.customer.example");
    assert.equal(one.routing, null);
    process.env.CUSTOM_SUBDOMAIN_CNAME = "ingress.example";
    assert.deepEqual(
      (await createCustomDomainRequest(db, authA, input)).routing,
      [{ type: "CNAME", value: "ingress.example" }],
    );
    process.env.CUSTOM_DOMAIN_INGRESS_IPS = "192.0.2.1,2001:db8::1";
    const apex = await createCustomDomainRequest(db, authA, {
      ...input,
      hostname: "customer.example",
      source: "custom_domain",
      wildcardRouting: false,
    });
    assert.deepEqual(apex.routing, [
      { type: "A", value: "192.0.2.1" },
      { type: "AAAA", value: "2001:db8::1" },
    ]);
    const events = await activityPage(db, a);
    assert.equal(
      events.items.filter((e) => e.action === "custom_domain_request").length,
      4,
    );
    assert.ok(!JSON.stringify(events).includes(one.proof.value));

    assert.equal(
      (await createCustomDomainRequest(db, authA, input)).id,
      one.id,
    );
    await assert.rejects(() =>
      createCustomDomainRequest(db, authA, {
        ...input,
        wildcardRouting: false,
      }),
    );
    const other = await createCustomDomainRequest(db, authB, {
      ...input,
      siteId: String(siteB.id),
    });
    await assert.rejects(() =>
      verifyCustomDomainRequest(db, authB, one.id, async () => []),
    );
    assert.equal(
      (await verifyCustomDomainRequest(db, authA, one.id, async () => []))
        .verification,
      "missing_or_incorrect",
    );
    assert.equal(
      (
        await verifyCustomDomainRequest(db, authA, one.id, async () => [
          ["wrong"],
        ])
      ).verification,
      "missing_or_incorrect",
    );
    assert.equal(
      (
        await verifyCustomDomainRequest(db, authA, one.id, async () => {
          throw Error("unavailable");
        })
      ).verification,
      "unavailable",
    );
    assert.equal(
      (await verifyCustomDomainRequest(db, authA, one.id)).verification,
      "unavailable",
    );
    await assert.rejects(
      () =>
        verifyCustomDomainRequest(db, authA, one.id, async () => {
          await db.query(
            "UPDATE accounts SET custom_domain_entitled=false WHERE id=$1",
            [a],
          );
          return [[one.proof.value]];
        }),
      (e) => e.code === "forbidden",
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM domains WHERE source <> 'platform'",
        )
      )[0].n,
      0,
    );
    await db.query(
      "UPDATE accounts SET custom_domain_entitled=true WHERE id=$1",
      [a],
    );
    let lookedUp;
    const [won, lost] = await Promise.allSettled([
      verifyCustomDomainRequest(db, authA, one.id, async (name) => {
        lookedUp = name;
        return [[one.proof.value]];
      }),
      verifyCustomDomainRequest(db, authB, other.id, async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return [[other.proof.value]];
      }),
    ]);
    assert.equal(lookedUp, "_codomain-verification.shop.customer.example");
    assert.equal([won, lost].filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(won.status, "fulfilled");
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM domains WHERE source <> 'platform'",
        )
      )[0].n,
      1,
    );
    assert.equal(
      (await db.query("SELECT count(*)::int AS n FROM domain_history"))[0].n,
      1,
    );
    const winner = won.status === "fulfilled" ? won.value : lost.value;
    assert.equal(winner.state, "Verified");
    assert.equal(
      (
        await db.query("SELECT state FROM domains WHERE source <> 'platform'")
      )[0].state,
      "Pending",
    );
    assert.equal(
      (await accountUsage(db, won.status === "fulfilled" ? a : b))
        .custom_subdomains,
      "1",
    );
    const winnerAuth = won.status === "fulfilled" ? authA : authB;
    await db.query("UPDATE accounts SET role='super_admin' WHERE id=$1", [a]);
    await assert.rejects(
      () =>
        changeDomainStatus(
          db,
          { kind: "super_admin", sessionHash: "a" },
          winner.domainId,
          "Active",
        ),
      (e) => e.code === "forbidden",
    );
    assert.equal(
      (
        await db.query("SELECT state FROM domains WHERE source <> 'platform'")
      )[0].state,
      "Pending",
    );

    assert.equal(
      (
        await verifyCustomDomainRequest(db, winnerAuth, winner.id, async () => {
          throw Error();
        })
      ).domainId,
      winner.domainId,
    );
    assert.deepEqual(await snapshot(), baseline);
    const afterLive = await live();
    assert.equal(afterLive.status, 200);
    assert.equal(await afterLive.text(), "hello");
    await changeDomainStatus(db, winnerAuth, winner.domainId, "Removed");
    const tombstoneRetry = await verifyCustomDomainRequest(
      db,
      winnerAuth,
      winner.id,
      async () => {
        throw Error("must not look up DNS again");
      },
    );
    assert.equal(tombstoneRetry.domainId, winner.domainId);
    assert.equal(
      (
        await db.query("SELECT state FROM domains WHERE id=$1", [
          winner.domainId,
        ])
      )[0].state,
      "Removed",
    );
    await assert.rejects(() =>
      verifyCustomDomainRequest(
        db,
        won.status === "fulfilled" ? authB : authA,
        won.status === "fulfilled" ? other.id : one.id,
        async () => [
          [won.status === "fulfilled" ? other.proof.value : one.proof.value],
        ],
      ),
    );
    assert.equal(
      (await db.query("SELECT count(*)::int AS n FROM domain_history"))[0].n,
      2,
    );
  } finally {
    if (mcpClient) await mcpClient.close();
    for (const child of [web, mcp]) {
      if (child && child.exitCode === null) {
        child.kill();
        await new Promise((resolve) => child.once("exit", resolve));
      }
    }
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
