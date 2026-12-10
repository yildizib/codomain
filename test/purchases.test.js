const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const http = require("node:http");
const { database } = require("../build/database");
const {
  quotePurchase,
  confirmPurchase,
  purchaseStatus,
} = require("../build/purchases");
const { claimPurchase, processPurchase } = require("../build/purchase-jobs");
const {
  fixtureProvider,
  purchaseConfig,
} = require("../build/purchase-provider");
const {
  createCustomDomainRequest,
  verifyCustomDomainRequest,
} = require("../build/custom-domains");
const { activityPage } = require("../build/activity");

test("purchase intent, proof conflict, lost response and routing recovery use local Cloudflare-shaped fixture", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-f015-"));
  let db, web, mcp, mcpClient;
  let posts = 0,
    writes = 0,
    drop = true,
    dnsDrop = true,
    zoneReady = false,
    zoneMode = "normal",
    ready = false,
    workflowFailed = false,
    price = "12.34";
  const records = [];
  const accountId = "fixture";
  const domain = "example.com";
  const server = http.createServer(async (req, res) => {
    const body = [];
    for await (const b of req) body.push(b);
    const input = body.length ? JSON.parse(Buffer.concat(body)) : undefined;
    assert.ok(req.url.startsWith("/client/v4/"));
    const path = req.url.slice("/client/v4".length);
    const send = (result) => {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          success: true,
          result,
          ...(Array.isArray(result) ? { result_info: { total_pages: 1 } } : {}),
        }),
      );
    };
    if (path === `/accounts/${accountId}/registrar/domain-check`) {
      assert.deepEqual(input.domains, [domain]);
      return send({
        domains: [
          {
            name: domain,
            registrable: true,
            tier: "standard",
            pricing: { currency: "USD", registration_cost: price },
          },
        ],
      });
    }
    const root = `/accounts/${accountId}/registrar/registrations/${domain}`;
    const wf = {
      completed: true,
      state: "succeeded",
      context: { domain_name: domain },
      created_at: new Date(Date.now() + 5000).toISOString(),
      links: { self: `${root}/registration-status`, resource: root },
    };
    if (path === `/accounts/${accountId}/registrar/registrations`) {
      posts++;
      assert.equal(input.domain_name, domain);
      assert.equal(input.years, 1);
      assert.equal(input.auto_renew, false);
      assert.deepEqual(Object.keys(input.contacts.registrant).sort(), [
        "email",
        "phone",
        "postal_info",
      ]);
      assert.equal(
        input.contacts.registrant.postal_info.name,
        "Synthetic Owner",
      );
      if (drop) {
        drop = false;
        req.socket.destroy();
        return;
      }
      return send(wf);
    }
    if (path === `${root}/registration-status`)
      return send(
        ready
          ? wf
          : {
              ...wf,
              completed: workflowFailed,
              state: workflowFailed ? "failed" : "pending",
            },
      );
    if (path === root)
      return send({
        domain_name: domain,
        created_at: new Date().toISOString(),
        expires_at: "2030-01-01T00:00:00Z",
        auto_renew: false,
        status: "active",
      });
    if (path.startsWith("/zones?")) {
      const exact = { id: "zone1", name: domain, account: { id: accountId } };
      if (zoneMode === "zero-pages") {
        res.setHeader("content-type", "application/json");
        return res.end(
          JSON.stringify({
            success: true,
            result: [],
            result_info: { total_pages: 0 },
          }),
        );
      }
      if (zoneMode === "malformed") {
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify({ success: true, result: [] }));
      }
      if (zoneMode === "multiple") return send([exact, exact]);
      if (zoneMode === "foreign")
        return send([{ ...exact, account: { id: "foreign" } }]);
      if (zoneMode === "mismatch")
        return send([{ ...exact, name: "other.example.com" }]);
      return send(zoneReady ? [exact] : []);
    }
    if (path.startsWith("/zones/zone1/dns_records?")) return send(records);
    if (path === "/zones/zone1/dns_records" && req.method === "POST") {
      writes++;
      records.push(input);
      if (dnsDrop) {
        dnsDrop = false;
        req.socket.destroy();
        return;
      }
      return send(input);
    }
    res.statusCode = 404;
    res.end("{}");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  Object.assign(process.env, {
    DATABASE_URL: "postgres://localhost:25497/postgres",
    PLATFORM_BASE_DOMAIN: "sites.platform.com",
    PREVIEW_BASE_DOMAIN: "preview.different.org",
    SERVICE_HOST: "app.platform.com",
    PURCHASE_LOCAL_ENABLED: "true",
    PURCHASE_PROVIDER_ACCOUNT: accountId,
    PURCHASE_FIXTURE_URL: `http://127.0.0.1:${server.address().port}`,
    CUSTOM_DOMAIN_INGRESS_IPS: "192.0.2.55",
  });
  try {
    zoneMode = "zero-pages";
    assert.equal(
      await fixtureProvider.routing(purchaseConfig(), domain, ["192.0.2.55"]),
      "pending",
    );
    for (const invalid of ["malformed", "multiple", "foreign", "mismatch"]) {
      zoneMode = invalid;
      assert.equal(
        await fixtureProvider.routing(purchaseConfig(), domain, ["192.0.2.55"]),
        "conflict",
      );
    }
    zoneMode = "normal";
    assert.equal(writes, 0);
    execFileSync("initdb", ["-D", dir, "-A", "trust", "--no-locale"], {
      stdio: "ignore",
    });
    execFileSync(
      "pg_ctl",
      [
        "-D",
        dir,
        "-o",
        "-p 25497 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    db = database();
    await db.initialize();
    await db.runMigrations();
    const [a, b] = await db.query(
      "INSERT INTO accounts(email,password_hash,registration_ip,verified_at,custom_domain_entitled) VALUES ('a@example.test','x','127.0.0.1',now(),true),('b@example.test','x','127.0.0.1',now(),true) RETURNING id",
    );
    await db.query(
      "INSERT INTO sessions VALUES ('a',$1,now()+interval '1 hour'),('b',$2,now()+interval '1 hour')",
      [a.id, b.id],
    );
    const [site] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
      [a.id],
    );
    const [platform] = await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'old.sites.platform.com','platform','Active') RETURNING id",
      [a.id, site.id],
    );
    await db.query(
      "INSERT INTO publications(domain_id,site_id,state) VALUES ($1,$2,'Online')",
      [platform.id, site.id],
    );
    const [upload] = await db.query(
      "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'old','x','Accepted') RETURNING id",
      [a.id, site.id],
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
      [site.id, artifact.id],
    );
    await db.query("UPDATE sites SET current_version_id=$2 WHERE id=$1", [
      site.id,
      version.id,
    ]);
    await db.query(
      "INSERT INTO publication_approvals(account_id,site_id,artifact_id,artifact_digest,action,domain_ids,request_key,expires_at,state) VALUES ($1,$2,$3,'digest','Publish',$4::jsonb,'old',now()+interval '1 hour','Approved')",
      [a.id, site.id, artifact.id, JSON.stringify([platform.id])],
    );
    mkdirSync(join(dir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"));
    writeFileSync(
      join(dir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "1"),
      "hello",
    );
    const snapshot = async () =>
      (
        await db.query(
          "SELECT s.current_version_id,p.state,a.domain_ids,a.state AS approval FROM sites s JOIN publications p ON p.site_id=s.id JOIN publication_approvals a ON a.site_id=s.id WHERE s.id=$1",
          [site.id],
        )
      )[0];
    const oldSnapshot = await snapshot();
    const [otherSite] = await db.query(
      "INSERT INTO sites(account_id,name) VALUES ($1,'other') RETURNING id",
      [b.id],
    );
    const auth = { kind: "dashboard", sessionHash: "a" },
      other = { kind: "dashboard", sessionHash: "b" };
    const raw = "a".repeat(64),
      token = "b".repeat(64);
    const hash = (x) => createHash("sha256").update(x).digest("hex");
    await db.query(
      "INSERT INTO sessions VALUES ($1,$2,now()+interval '1 hour')",
      [hash(raw), a.id],
    );
    await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active')",
      [a.id, hash(token)],
    );
    const env = {
      ...process.env,
      PUBLIC_ORIGIN: "http://localhost:25498",
      TRUSTED_PROXY_IP: "127.0.0.1",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "25500",
      SMTP_FROM: "test@example.test",
      PORT: "25498",
      CONTENT_ROOT: dir,
      QUARANTINE_ROOT: dir,
      LIVE_LISTEN_HOST: "127.0.0.1",
      LIVE_PORT: "25501",
      PREVIEW_LISTEN_HOST: "127.0.0.1",
      PREVIEW_PORT: "25503",
      TLS_PERMISSION_HOST: "127.0.0.1",
      TLS_PERMISSION_PORT: "25502",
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
        MCP_PORT: "25499",
        MCP_LISTEN_HOST: "127.0.0.1",
      },
      stdio: "ignore",
    });
    for (const port of [25498, 25499]) {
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
      assert.ok(ready);
    }
    const live = (host) =>
      new Promise((resolve, reject) =>
        http
          .get(
            { host: "127.0.0.1", port: 25501, path: "/", headers: { host } },
            (res) => {
              let body = "";
              res.on("data", (x) => (body += x));
              res.on("end", () => resolve({ status: res.statusCode, body }));
            },
          )
          .on("error", reject),
      );
    assert.deepEqual(await live("old.sites.platform.com"), {
      status: 200,
      body: "hello",
    });
    const cookie = `__Host-session=${raw}`;
    const dashboard = await fetch("http://127.0.0.1:25498/purchases", {
      headers: { cookie },
    });
    assert.equal(dashboard.status, 200);
    const post = (action, body, origin = "http://localhost:25498") =>
      fetch(`http://127.0.0.1:25498/purchases/${action}`, {
        method: "POST",
        headers: {
          cookie,
          origin,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams(body),
      });
    assert.equal(
      (await post("quote", {}, "https://foreign.example")).status,
      403,
    );
    const page = await post("quote", {
      site_id: String(site.id),
      hostname: domain,
    });
    assert.equal(page.status, 201);
    assert.match(await page.text(), /1234 minor units USD/);
    const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
    const {
      StreamableHTTPClientTransport,
    } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
    mcpClient = new Client({ name: "f015-test", version: "1" });
    await mcpClient.connect(
      new StreamableHTTPClientTransport(new URL("http://127.0.0.1:25499/mcp"), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    const contact = {
      name: "Synthetic Owner",
      email: "owner@example.test",
      phone: "+15555550101",
      street: "1 Test St",
      city: "Test",
      state: "CA",
      postalCode: "90000",
      countryCode: "US",
    };
    delete process.env.PURCHASE_LOCAL_ENABLED;
    await assert.rejects(
      () => quotePurchase(db, auth, String(site.id), domain),
      (e) => e.code === "unavailable",
    );
    process.env.PURCHASE_LOCAL_ENABLED = "true";
    await assert.rejects(
      () => quotePurchase(db, auth, String(otherSite.id), domain),
      (e) => e.code === "site_not_found",
    );
    await assert.rejects(() =>
      quotePurchase(db, auth, String(site.id), "platform.com"),
    );
    await assert.rejects(
      () => quotePurchase(db, auth, String(site.id), "shop.example.com"),
      (e) => e.code === "invalid",
    );
    const q = await quotePurchase(db, auth, String(site.id), "Example.COM.");
    assert.equal(q.priceMinor, 1234);
    assert.equal(q.autoRenew, false);
    const intent = {
      quoteId: q.id,
      requestKey: "key-one",
      confirmed: true,
      registrant: contact,
    };
    await assert.rejects(() =>
      confirmPurchase(db, auth, { ...intent, confirmed: false }),
    );
    await db.query(
      "CREATE FUNCTION fail_purchase_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'private %', NEW.registrant; END $$",
    );
    await db.query(
      "CREATE TRIGGER fail_purchase_fixture BEFORE INSERT ON domain_purchases FOR EACH ROW EXECUTE FUNCTION fail_purchase_fixture()",
    );
    await assert.rejects(
      () => confirmPurchase(db, auth, intent),
      (e) =>
        e.code === "unavailable" && !String(e.stack).includes(contact.email),
    );
    await db.query("DROP TRIGGER fail_purchase_fixture ON domain_purchases");
    await db.query("DROP FUNCTION fail_purchase_fixture()");
    const viaMcp = await mcpClient.callTool({
      name: "domain_purchase_confirm",
      arguments: {
        quote_id: q.id,
        request_key: intent.requestKey,
        confirmed: true,
        registrant: contact,
      },
    });
    assert.ok(!viaMcp.isError);
    const one = JSON.parse(viaMcp.content[0].text);
    const statusPage = await post("status", { purchase_id: one.id });
    assert.equal(statusPage.status, 201);
    assert.match(await statusPage.text(), /Queued/);
    assert.equal(one.state, "Queued");
    assert.equal(one.termYears, 1);
    assert.equal(one.autoRenew, false);
    assert.equal((await confirmPurchase(db, auth, intent)).id, one.id);
    await assert.rejects(() =>
      confirmPurchase(db, auth, {
        ...intent,
        registrant: { ...contact, name: "Different" },
      }),
    );
    await assert.rejects(() => purchaseStatus(db, other, one.id));
    const q2 = await quotePurchase(db, other, String(otherSite.id), domain);
    await assert.rejects(
      () =>
        confirmPurchase(db, other, {
          ...intent,
          quoteId: q2.id,
          requestKey: "other",
        }),
      (e) => e.code === "unavailable",
    );
    const proof = await createCustomDomainRequest(db, other, {
      siteId: String(otherSite.id),
      hostname: domain,
      source: "custom_domain",
      wildcardRouting: false,
    });
    await assert.rejects(
      () =>
        verifyCustomDomainRequest(db, other, proof.id, async () => [
          [proof.proof.value],
        ]),
      (e) => e.code === "unavailable",
    );
    price = "14.00";
    let claim = await claimPurchase(db);
    await processPurchase(db, claim);
    assert.equal(posts, 0);
    assert.equal((await purchaseStatus(db, auth, one.id)).state, "Failed");
    price = "12.34";
    const mcpQuote = await mcpClient.callTool({
      name: "domain_purchase_quote",
      arguments: { site_id: String(site.id), hostname: domain },
    });
    assert.ok(!mcpQuote.isError);
    const newQuote = JSON.parse(mcpQuote.content[0].text);
    const confirmPage = await post("confirm", {
      quote_id: newQuote.id,
      request_key: "new-confirmation",
      confirmed: "yes",
      ...contact,
    });
    assert.equal(confirmPage.status, 201);
    const [second] = await db.query(
      "SELECT id::text FROM domain_purchases WHERE request_key='new-confirmation'",
    );
    await db.query("UPDATE accounts SET status='Inactive' WHERE id=$1", [a.id]);
    claim = await claimPurchase(db);
    await processPurchase(db, claim);
    assert.equal(posts, 0);
    await db.query("UPDATE accounts SET status='Active' WHERE id=$1", [a.id]);
    await db.query(
      "UPDATE purchase_jobs SET next_attempt_at=now() WHERE purchase_id=$1",
      [second.id],
    );
    claim = await claimPurchase(db);
    await processPurchase(db, claim, {
      ...fixtureProvider,
      quote: async (config, host) => {
        const result = await fixtureProvider.quote(config, host);
        await db.query(
          "UPDATE accounts SET custom_domain_entitled=false WHERE id=$1",
          [a.id],
        );
        return result;
      },
    });
    assert.equal(posts, 0);
    await db.query(
      "UPDATE accounts SET custom_domain_entitled=true WHERE id=$1",
      [a.id],
    );
    await db.query(
      "UPDATE purchase_jobs SET next_attempt_at=now() WHERE purchase_id=$1",
      [second.id],
    );
    claim = await claimPurchase(db);
    await processPurchase(db, claim, {
      ...fixtureProvider,
      quote: async (config, host) => {
        const result = await fixtureProvider.quote(config, host);
        await db.query(
          "UPDATE purchase_jobs SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE purchase_id=$1",
          [second.id],
        );
        return result;
      },
    });
    assert.equal(posts, 0);
    claim = await claimPurchase(db);
    await processPurchase(db, claim);
    assert.equal(
      (await purchaseStatus(db, auth, second.id)).state,
      "Reconciling",
    );
    assert.equal(posts, 1);
    workflowFailed = true;
    await db.query(
      "UPDATE purchase_jobs SET next_attempt_at=now() WHERE purchase_id=$1",
      [second.id],
    );
    claim = await claimPurchase(db);
    await processPurchase(db, claim);
    assert.equal(
      (await purchaseStatus(db, auth, second.id)).state,
      "Reconciling",
    );
    assert.equal(posts, 1);
    workflowFailed = false;
    ready = true;
    await db.query(
      "UPDATE purchase_jobs SET next_attempt_at=now() WHERE purchase_id=$1",
      [second.id],
    );
    claim = await claimPurchase(db);
    await processPurchase(db, claim);
    assert.equal(
      (await purchaseStatus(db, auth, second.id)).routingState,
      "Pending",
    );
    assert.equal(writes, 0);
    assert.equal(posts, 1);
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM domains WHERE purchase_id=$1",
          [second.id],
        )
      )[0].n,
      1,
    );
    zoneReady = true;
    await db.query(
      "UPDATE purchase_jobs SET next_attempt_at=now() WHERE purchase_id=$1",
      [second.id],
    );
    claim = await claimPurchase(db);
    await processPurchase(db, claim);
    assert.equal(
      (await purchaseStatus(db, auth, second.id)).routingState,
      "Pending",
    );
    assert.equal(writes, 1);
    assert.equal(posts, 1);
    await db.query(
      "UPDATE purchase_jobs SET next_attempt_at=now() WHERE purchase_id=$1",
      [second.id],
    );
    claim = await claimPurchase(db);
    let enteredResolve,
      resumeResolve,
      calls = 0;
    const entered = new Promise((resolve) => (enteredResolve = resolve)),
      resume = new Promise((resolve) => (resumeResolve = resolve));
    const guarded = {
      ...fixtureProvider,
      routing: async (...args) => {
        calls++;
        enteredResolve();
        await resume;
        return fixtureProvider.routing(...args);
      },
    };
    const stale = processPurchase(db, claim, guarded);
    await entered;
    await db.query(
      "UPDATE purchase_jobs SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE purchase_id=$1",
      [second.id],
    );
    const next = await claimPurchase(db);
    await processPurchase(db, next, guarded);
    assert.equal(calls, 1);
    resumeResolve();
    await stale;
    assert.equal(
      (await purchaseStatus(db, auth, second.id)).routingState,
      "Pending",
    );
    await db.query(
      "UPDATE purchase_jobs SET next_attempt_at=now() WHERE purchase_id=$1",
      [second.id],
    );
    claim = await claimPurchase(db);
    await processPurchase(db, claim);
    const got = await purchaseStatus(db, auth, second.id);
    const mcpStatus = await mcpClient.callTool({
      name: "domain_purchase_status",
      arguments: { purchase_id: second.id },
    });
    assert.equal(JSON.parse(mcpStatus.content[0].text).state, "Registered");
    assert.equal(got.state, "Registered");
    assert.equal(got.routingState, "Ready");
    assert.ok(got.domainId);
    assert.equal(posts, 1);
    assert.equal(writes, 1);
    assert.equal(
      (
        await db.query("SELECT state FROM domains WHERE id=$1", [got.domainId])
      )[0].state,
      "Pending",
    );
    records.push(
      { type: "TXT", name: domain, content: "unrelated", proxied: false },
      { type: "A", name: domain, content: "192.0.2.99", proxied: false },
    );
    assert.equal(
      await fixtureProvider.routing(purchaseConfig(), domain, ["192.0.2.55"]),
      "conflict",
    );
    assert.equal(writes, 1);
    assert.ok(
      records.some((r) => r.type === "TXT" && r.content === "unrelated"),
    );
    assert.deepEqual(await live("old.sites.platform.com"), {
      status: 200,
      body: "hello",
    });
    assert.equal((await live(domain)).status, 404);
    assert.deepEqual(await snapshot(), oldSnapshot);
    const activity = await activityPage(db, a.id);
    assert.ok(!JSON.stringify(activity).includes(contact.email));
    assert.equal(await claimPurchase(db), undefined);
    const disabled = spawnSync("node", ["build/purchase-worker.js"], {
      env: { ...env, PURCHASE_LOCAL_ENABLED: "false" },
      encoding: "utf8",
    });
    assert.equal(disabled.status, 1);
    assert.match(disabled.stderr, /Purchase worker unavailable/);
    const idle = spawn("node", ["build/purchase-worker.js"], {
      env,
      stdio: "ignore",
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(idle.exitCode, null);
    idle.kill("SIGTERM");
    await new Promise((resolve) => idle.once("exit", resolve));
    assert.equal(idle.exitCode, 0);
    const provider = {
      ...fixtureProvider,
      quote: async () => ({
        available: true,
        tier: "standard",
        priceMinor: 1234,
        currency: "USD",
      }),
    };
    const [raceA, raceB] = await Promise.all([
      quotePurchase(db, auth, String(site.id), "example.net", provider),
      quotePurchase(db, other, String(otherSite.id), "example.net", provider),
    ]);
    const [ra, rb] = await Promise.allSettled([
      confirmPurchase(db, auth, {
        ...intent,
        quoteId: raceA.id,
        requestKey: "race-a",
      }),
      confirmPurchase(db, other, {
        ...intent,
        quoteId: raceB.id,
        requestKey: "race-b",
      }),
    ]);
    assert.equal([ra, rb].filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM purchase_reservations WHERE hostname='example.net'",
        )
      )[0].n,
      1,
    );
  } finally {
    if (mcpClient) await mcpClient.close();
    for (const child of [web, mcp])
      if (child && child.exitCode === null) {
        child.kill();
        await new Promise((resolve) => child.once("exit", resolve));
      }
    await new Promise((resolve) => server.close(resolve));
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
