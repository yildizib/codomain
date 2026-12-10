const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const http = require("node:http");
const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { database } = require("../build/database");
const {
  changeAccountStatus,
  changeDomainStatus,
  accountUsage,
} = require("../build/administration");
const {
  checkSubdomainAvailability,
  allocateSubdomain,
} = require("../build/subdomains");
const { activityPage } = require("../build/activity");

test("account and domain administration is scoped, atomic and records content once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "codomain-f012-pg-"));
  const old = process.env.DATABASE_URL;
  let db, app, mcp;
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
        "-p 25464 -h 127.0.0.1",
        "-l",
        join(dir, "log"),
        "start",
      ],
      { stdio: "ignore" },
    );
    process.env.DATABASE_URL = "postgres://localhost:25464/postgres";
    db = database();
    await db.initialize();
    const migrations = db.migrations;
    db.migrations = migrations.filter(
      (migration) =>
        Number(migration.constructor.name.slice(-13)) < 1700000000014,
    );
    await db.runMigrations({ transaction: "all" });
    const legacy = (
      await db.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('legacy@example.test','x','192.0.2.3',now()) RETURNING id",
      )
    )[0].id;
    const legacySite = (
      await db.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'legacy') RETURNING id",
        [legacy],
      )
    )[0].id;
    await db.query(
      "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'legacy.sites.example.test','platform','Active')",
      [legacy, legacySite],
    );
    db.migrations = migrations;
    await db.runMigrations({ transaction: "all" });
    assert.equal(
      (await db.query("SELECT role FROM accounts WHERE id=$1", [legacy]))[0]
        .role,
      "customer",
    );
    assert.equal(
      (
        await db.query("SELECT state FROM domains WHERE account_id=$1", [
          legacy,
        ])
      )[0].state,
      "Active",
    );
    const a = (
      await db.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at,role) VALUES ('admin@example.test','x','192.0.2.1',now(),'super_admin') RETURNING id",
      )
    )[0].id;
    const b = (
      await db.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('owner@example.test','x','192.0.2.2',now()) RETURNING id",
      )
    )[0].id;
    await db.query(
      "INSERT INTO sessions VALUES ('admin',$1,now()+interval '1 hour'),('owner',$2,now()+interval '1 hour')",
      [a, b],
    );
    const adminToken = "a".repeat(64),
      ownerToken = "b".repeat(64);
    for (const [token, id] of [
      [adminToken, a],
      [ownerToken, b],
    ])
      await db.query(
        "INSERT INTO sessions VALUES ($1,$2,now()+interval '1 hour')",
        [createHash("sha256").update(token).digest("hex"), id],
      );
    app = spawn("node", ["build/main.js"], {
      stdio: "ignore",
      env: {
        ...process.env,
        PUBLIC_ORIGIN: "http://localhost:25465",
        TRUSTED_PROXY_IP: "127.0.0.1",
        PORT: "25465",
        LISTEN_HOST: "127.0.0.1",
        TLS_PERMISSION_HOST: "127.0.0.1",
        TLS_PERMISSION_PORT: "25466",
        CONTENT_ROOT: dir,
        LIVE_LISTEN_HOST: "127.0.0.1",
        LIVE_PORT: "25468",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: "25",
        SMTP_FROM: "test@example.com",
        PLATFORM_BASE_DOMAIN: "sites.example.test",
        POLICY_TERMS_VERSION: "v1",
        POLICY_TERMS_TEXT: "terms",
        POLICY_RULES_VERSION: "v1",
        POLICY_RULES_TEXT: "rules",
        POLICY_DISCLAIMERS_VERSION: "v1",
        POLICY_DISCLAIMERS_TEXT: "disclaimers",
      },
    });
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch("http://127.0.0.1:25465/health")).ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(ready);
    const request = (path, token, options = {}) =>
      fetch(`http://127.0.0.1:25465${path}`, {
        ...options,
        redirect: "manual",
        headers: {
          cookie: `__Host-session=${token}`,
          ...(options.headers || {}),
        },
      });
    assert.equal((await request("/admin", ownerToken)).status, 403);
    assert.equal((await request("/admin", adminToken)).status, 200);
    assert.equal(
      (
        await request(`/admin/accounts/${b}`, adminToken, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            origin: "http://evil.test",
          },
          body: "state=Inactive",
        })
      ).status,
      403,
    );
    const saveAllowance = (token, body, origin = "http://localhost:25465") =>
      request("/admin/allowance", token, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin,
        },
        body,
      });
    assert.equal((await saveAllowance(ownerToken, "allowance=3")).status, 403);
    assert.equal(
      (await saveAllowance(adminToken, "allowance=3", "http://evil.test"))
        .status,
      403,
    );
    for (const body of [
      "allowance=",
      "allowance=-1",
      "allowance=1.5",
      "allowance=2147483648",
      "allowance=1&allowance=2",
    ])
      assert.equal((await saveAllowance(adminToken, body)).status, 400);
    assert.equal((await saveAllowance(adminToken, "allowance=4")).status, 302);
    assert.equal((await saveAllowance(adminToken, "allowance=5")).status, 302);
    assert.deepEqual(
      (
        await db.query(
          "SELECT previous_value,new_value,actor_account_id FROM product_setting_history ORDER BY id",
        )
      ).map((h) => [h.previous_value, h.new_value, h.actor_account_id]),
      [
        [5, 4, a],
        [4, 5, a],
      ],
    );
    const bearer = "c".repeat(64);
    await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active')",
      [b, createHash("sha256").update(bearer).digest("hex")],
    );
    mcp = spawn("node", ["build/mcp.js"], {
      stdio: "ignore",
      env: {
        ...process.env,
        PUBLIC_ORIGIN: "https://app.example.test",
        QUARANTINE_ROOT: dir,
        PLATFORM_BASE_DOMAIN: "sites.example.test",
        MCP_PORT: "25467",
        MCP_LISTEN_HOST: "127.0.0.1",
      },
    });
    let mcpReady = false;
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch("http://127.0.0.1:25467/health")).ok) {
          mcpReady = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(mcpReady);
    const toolCall = async (name, args, token = bearer) => {
      const response = await fetch("http://127.0.0.1:25467/mcp", {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      });
      const raw = await response.text();
      const packet = JSON.parse(
        raw.startsWith("event:")
          ? raw
              .split("\n")
              .find((line) => line.startsWith("data: "))
              .slice(6)
          : raw,
      );
      return packet.result;
    };
    const checkAllowance = async () =>
      JSON.parse(
        (await toolCall("subdomain_check", { label: "quota-observation" }))
          .content[0].text,
      ).advisory_allowance;
    const waitFor = async (predicate) => {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        if (await predicate()) return;
        await new Promise((r) => setTimeout(r, 20));
      }
      assert.fail("Timed out waiting for listener state");
    };
    await waitFor(async () => (await checkAllowance()) === 5);
    await db.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND query='LISTEN product_settings_changed'",
    );
    await waitFor(
      async () =>
        (await checkAllowance()) === null &&
        (await (await request("/admin", adminToken)).text()).includes(
          "Default allowance: Unavailable",
        ),
    );
    assert.equal((await saveAllowance(adminToken, "allowance=0")).status, 302);
    const denied = await toolCall("subdomain_allocate", {
      label: "disconnect-denied",
    });
    assert.equal(denied.isError, true);
    assert.equal(denied.content[0].text, "quota");
    await waitFor(
      async () =>
        (await checkAllowance()) === 0 &&
        (await (await request("/admin", adminToken)).text()).includes(
          "Default allowance: 0",
        ),
    );
    const raceAccount = (
      await db.query(
        "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('quota-race@example.test','x','192.0.2.4',now()) RETURNING id",
      )
    )[0].id;
    const raceSession = "d".repeat(64),
      raceBearer = "e".repeat(64);
    await db.query(
      "INSERT INTO sessions VALUES ($1,$2,now()+interval '1 hour')",
      [createHash("sha256").update(raceSession).digest("hex"), raceAccount],
    );
    await db.query(
      "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active')",
      [raceAccount, createHash("sha256").update(raceBearer).digest("hex")],
    );
    assert.equal((await saveAllowance(adminToken, "allowance=1")).status, 302);
    await waitFor(async () => (await checkAllowance()) === 1);
    const [webRace, mcpRace] = await Promise.all([
      request("/subdomains/allocate", raceSession, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "http://localhost:25465",
        },
        body: "label=lowered-web",
      }),
      toolCall("subdomain_allocate", { label: "lowered-mcp" }, raceBearer),
    ]);
    const webText = await webRace.text();
    assert.equal(
      Number(webText.includes("Allocated")) + Number(!mcpRace.isError),
      1,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM domains WHERE account_id=$1",
          [raceAccount],
        )
      )[0].n,
      1,
    );
    assert.equal((await saveAllowance(adminToken, "allowance=5")).status, 302);
    const quotaGate = db.createQueryRunner();
    await quotaGate.connect();
    await quotaGate.startTransaction();
    await quotaGate.query(
      "SELECT integer_value FROM product_settings WHERE key='platform_subdomain_allowance' FOR UPDATE",
    );
    const pendingSave = saveAllowance(adminToken, "allowance=0");
    await waitFor(
      async () =>
        (
          await db.query(
            "SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%product_settings%FOR UPDATE%'",
          )
        )[0].n > 0,
    );
    const pendingAllocation = toolCall("subdomain_allocate", {
      label: "save-ordered-denied",
    });
    await waitFor(
      async () =>
        (
          await db.query(
            "SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%product_settings%FOR SHARE%'",
          )
        )[0].n > 0,
    );
    await quotaGate.commitTransaction();
    await quotaGate.release();
    assert.equal((await pendingSave).status, 302);
    const orderedResult = await pendingAllocation;
    assert.equal(orderedResult.isError, true);
    assert.equal(orderedResult.content[0].text, "quota");
    assert.equal((await saveAllowance(adminToken, "allowance=5")).status, 302);
    const callMcp = async (id, state) => {
      const response = await fetch("http://127.0.0.1:25467/mcp", {
        method: "POST",
        headers: {
          authorization: `Bearer ${bearer}`,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "domain_change",
            arguments: { domain_id: id, state },
          },
        }),
      });
      return response.text();
    };
    const site = (
      await db.query(
        "INSERT INTO sites(account_id,name) VALUES ($1,'site') RETURNING id",
        [b],
      )
    )[0].id;
    const d = (
      await db.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'one.sites.example.test','platform','Active'),($1,$2,'two.sites.example.test','platform','Active') RETURNING id",
        [b, site],
      )
    ).map((x) => x.id);
    const post = (path, token, state) =>
      request(path, token, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "http://localhost:25465",
        },
        body: `state=${state}`,
      });
    assert.equal(
      (await post(`/admin/domains/${d[1]}`, adminToken, "Inactive")).status,
      302,
    );
    assert.equal(
      (await post(`/admin/domains/${d[1]}`, adminToken, "Active")).status,
      302,
    );
    assert.match(await callMcp(d[1], "Inactive"), /Domain updated/);
    assert.equal(
      (await post(`/admin/domains/${d[1]}`, adminToken, "Active")).status,
      302,
    );
    assert.equal(
      (await post(`/admin/accounts/${b}`, ownerToken, "Inactive")).status,
      403,
    );
    assert.match(
      await (await request("/admin", adminToken)).text(),
      new RegExp(`actor ${a}`),
    );
    const upload = (
      await db.query(
        "INSERT INTO upload_sessions(account_id,site_id,request_key,manifest_hash,state) VALUES ($1,$2,'request','hash','Open') RETURNING id",
        [b, site],
      )
    )[0].id;
    await db.query(
      "INSERT INTO upload_files(upload_id,path,size,sha256,ready) VALUES ($1,'ready',100,'hash',true),($1,'pending',900,'hash',false)",
      [upload],
    );
    await db.query(
      "INSERT INTO upload_files(upload_id,path,size,sha256,ready) VALUES ($1,'large',9007199254740993,'hash',true)",
      [upload],
    );
    const operation = (
      await db.query(
        "INSERT INTO upload_operations(upload_id,state) VALUES ($1,'Ready') RETURNING id",
        [upload],
      )
    )[0].id;
    const artifact = (
      await db.query(
        "INSERT INTO sealed_artifacts(operation_id,storage_key,manifest) VALUES ($1,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',$2::jsonb) RETURNING id",
        [
          operation,
          JSON.stringify([{ size: 100, fileId: "1", path: "index.html" }]),
        ],
      )
    )[0].id;
    const version = (
      await db.query(
        "INSERT INTO site_versions(site_id,artifact_id) VALUES ($1,$2) RETURNING id",
        [site, artifact],
      )
    )[0].id;
    const removedVersion = (
      await db.query(
        "INSERT INTO site_versions(site_id,artifact_id) VALUES ($1,$2) RETURNING id",
        [site, artifact],
      )
    )[0].id;
    await db.query(
      "UPDATE site_versions SET removed_at=now(),removal_actor='customer',removal_source='dashboard',removal_reason='manual' WHERE id=$1",
      [removedVersion],
    );
    await db.query("UPDATE sites SET current_version_id=$2 WHERE id=$1", [
      site,
      version,
    ]);
    await db.query(
      "INSERT INTO publications(domain_id,site_id,state) VALUES ($1,$3,'Online'),($2,$3,'Online')",
      [d[0], d[1], site],
    );
    mkdirSync(join(dir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"));
    writeFileSync(
      join(dir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "1"),
      "x".repeat(100),
    );
    const live = (host) =>
      new Promise((resolve, reject) => {
        http
          .get({ host: "127.0.0.1", port: 25468, headers: { host } }, (res) => {
            let body = "";
            res.on("data", (chunk) => (body += chunk));
            res.on("end", () =>
              resolve({ status: res.statusCode, text: async () => body }),
            );
          })
          .on("error", reject);
      });
    const tls = (host) =>
      fetch(`http://127.0.0.1:25466/tls/permission?domain=${host}`);
    assert.equal(
      (
        await db.query(
          "SELECT sa.storage_key FROM domains d JOIN sites s ON s.id=d.site_id AND s.account_id=d.account_id JOIN publications p ON p.domain_id=d.id AND p.site_id=s.id AND p.state='Online' JOIN site_versions v ON v.id=s.current_version_id AND v.site_id=s.id JOIN sealed_artifacts sa ON sa.id=v.artifact_id JOIN upload_operations o ON o.id=sa.operation_id AND o.state='Ready' JOIN upload_sessions u ON u.id=o.upload_id AND u.site_id=s.id AND u.account_id=s.account_id WHERE d.hostname=$1 AND d.source='platform' AND d.state='Active'",
          ["one.sites.example.test"],
        )
      ).length,
      1,
    );
    assert.equal(
      await (await live("one.sites.example.test")).text(),
      "x".repeat(100),
    );
    assert.equal((await tls("one.sites.example.test")).status, 200);
    await db.query(
      "CREATE FUNCTION reject_domain_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced test failure'; END $$",
    );
    await db.query(
      "CREATE TRIGGER reject_domain_history BEFORE INSERT ON domain_history FOR EACH ROW EXECUTE FUNCTION reject_domain_history()",
    );
    await assert.rejects(
      changeDomainStatus(
        db,
        { kind: "super_admin", sessionHash: "admin" },
        d[0],
        "Inactive",
      ),
    );
    assert.equal(
      (await post(`/domains/${d[0]}`, ownerToken, "Inactive")).status,
      500,
    );
    await callMcp(d[0], "Inactive");
    assert.equal(
      (await db.query("SELECT state FROM domains WHERE id=$1", [d[0]]))[0]
        .state,
      "Active",
    );
    assert.equal(
      (
        await db.query("SELECT state FROM publications WHERE domain_id=$1", [
          d[0],
        ])
      )[0].state,
      "Online",
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM publication_history WHERE domain_id=$1",
          [d[0]],
        )
      )[0].n,
      0,
    );
    await db.query("DROP TRIGGER reject_domain_history ON domain_history");
    await db.query("DROP FUNCTION reject_domain_history()");
    await assert.rejects(
      changeDomainStatus(
        db,
        { kind: "dashboard", sessionHash: "admin" },
        d[0],
        "Removed",
      ),
    );
    await changeDomainStatus(
      db,
      { kind: "super_admin", sessionHash: "admin" },
      d[0],
      "Inactive",
    );
    assert.equal((await live("one.sites.example.test")).status, 404);
    assert.equal((await tls("one.sites.example.test")).status, 403);
    assert.equal(
      await (await live("two.sites.example.test")).text(),
      "x".repeat(100),
    );
    assert.deepEqual(
      (
        await db.query(
          "SELECT domain_id::text,state FROM publications ORDER BY domain_id",
        )
      ).map((x) => x.state),
      ["Offline", "Online"],
    );
    assert.equal(
      (
        await db.query("SELECT actor,source,new_state FROM publication_history")
      )[0].actor,
      a,
    );
    await changeDomainStatus(
      db,
      { kind: "super_admin", sessionHash: "admin" },
      d[0],
      "Inactive",
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM domain_history h JOIN domains d ON d.id=h.domain_id WHERE d.account_id=$1",
          [b],
        )
      )[0].n,
      5,
    );
    assert.equal(
      (await post(`/domains/${d[0]}`, ownerToken, "Removed")).status,
      302,
    );
    const extra = (
      await db.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state) VALUES ($1,$2,'three.example.test','platform','Active') RETURNING id",
        [b, site],
      )
    )[0].id;
    assert.match(await callMcp(extra, "Removed"), /Domain updated/);
    assert.match(await callMcp(extra, "Removed"), /Domain updated/);
    assert.equal(
      (await post(`/domains/${d[0]}`, ownerToken, "Removed")).status,
      302,
    );
    const foreign = (
      await db.query("SELECT id::text FROM domains WHERE account_id=$1", [
        legacy,
      ])
    )[0].id;
    assert.match(await callMcp(foreign, "Removed"), /Domain unavailable/);
    assert.equal(
      (await post(`/domains/${foreign}`, ownerToken, "Removed")).status,
      403,
    );
    const beforeMalformed = (
      await db.query(
        "SELECT count(*)::int n FROM customer_activity_observations WHERE action='domain_change'",
      )
    )[0].n;
    await callMcp("bad", "Removed");
    await post("/domains/bad", ownerToken, "Removed");
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM customer_activity_observations WHERE action='domain_change'",
        )
      )[0].n,
      beforeMalformed,
    );
    const observations = await db.query(
      "SELECT source,outcome,resource_type,resource_id::text FROM customer_activity_observations WHERE account_id=$1 AND action='domain_change' ORDER BY id",
      [b],
    );
    assert.ok(
      observations.some(
        (x) =>
          x.source === "mcp" &&
          x.outcome === "replayed" &&
          x.resource_type === "domain" &&
          x.resource_id === extra,
      ),
    );
    assert.ok(
      observations.some(
        (x) =>
          x.source === "dashboard" &&
          x.outcome === "replayed" &&
          x.resource_type === "domain" &&
          x.resource_id === d[0],
      ),
    );
    for (const source of ["mcp", "dashboard"])
      assert.ok(
        observations.some(
          (x) =>
            x.source === source &&
            x.outcome === "denied" &&
            x.resource_id === null,
        ),
      );
    assert.ok(
      observations.some(
        (x) =>
          x.source === "dashboard" &&
          x.outcome === "failed" &&
          x.resource_id === null,
      ),
    );
    assert.ok(
      observations.some(
        (x) =>
          x.source === "mcp" &&
          x.outcome === "failed" &&
          x.resource_id === null,
      ),
    );
    const projected = (await activityPage(db, b)).items.filter(
      (x) => x.action === "domain_change",
    );
    assert.ok(
      projected.some(
        (x) => x.outcome === "replayed" && x.resource_id === extra,
      ),
    );
    assert.ok(
      projected.some((x) => x.outcome === "denied" && x.resource_id === null),
    );
    assert.ok(
      !(await activityPage(db, legacy)).items.some(
        (x) => x.action === "domain_change",
      ),
    );
    await db.query(
      "CREATE FUNCTION reject_observation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced observation failure'; END $$",
    );
    await db.query(
      "CREATE TRIGGER reject_observation BEFORE INSERT ON customer_activity_observations FOR EACH ROW EXECUTE FUNCTION reject_observation()",
    );
    assert.match(await callMcp(extra, "Removed"), /Domain updated/);
    assert.equal(
      (await post(`/domains/${d[0]}`, ownerToken, "Removed")).status,
      302,
    );
    await db.query(
      "DROP TRIGGER reject_observation ON customer_activity_observations",
    );
    await db.query("DROP FUNCTION reject_observation()");
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM domain_history WHERE domain_id=$1 AND new_state='Removed'",
          [extra],
        )
      )[0].n,
      1,
    );
    process.env.PLATFORM_BASE_DOMAIN = "sites.example.test";
    const ownerAuth = { kind: "dashboard", sessionHash: "owner" };
    assert.equal(
      (await checkSubdomainAvailability(db, ownerAuth, "one")).available,
      false,
    );
    await assert.rejects(
      allocateSubdomain(db, ownerAuth, "one", site),
      (error) => error.code === "unavailable",
    );
    const replacement = await allocateSubdomain(
      db,
      ownerAuth,
      "replacement",
      site,
    );
    assert.ok(replacement.id);
    await changeDomainStatus(db, ownerAuth, replacement.id, "Removed");
    assert.equal(
      (
        await db.query(
          "SELECT actor,source FROM domain_history WHERE domain_id=$1 ORDER BY id DESC LIMIT 1",
          [extra],
        )
      )[0].source,
      "mcp",
    );
    await assert.rejects(
      changeDomainStatus(
        db,
        { kind: "super_admin", sessionHash: "admin" },
        d[0],
        "Active",
      ),
    );
    assert.equal(
      (await db.query("SELECT state FROM domains WHERE id=$1", [d[1]]))[0]
        .state,
      "Active",
    );
    await db.query("UPDATE accounts SET role='customer' WHERE id=$1", [a]);
    await assert.rejects(changeAccountStatus(db, "admin", b, "Inactive"));
    await db.query("UPDATE accounts SET role='super_admin' WHERE id=$1", [a]);
    const gate = db.createQueryRunner();
    await gate.connect();
    await gate.startTransaction();
    await gate.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [a]);
    await db.query(
      "UPDATE sessions SET expires_at=clock_timestamp()+interval '300 milliseconds' WHERE token_hash='admin'",
    );
    const waiting = changeAccountStatus(db, "admin", b, "Inactive");
    await new Promise((resolve) => setTimeout(resolve, 500));
    await gate.commitTransaction();
    await gate.release();
    await assert.rejects(waiting);
    assert.equal(
      (await db.query("SELECT status FROM accounts WHERE id=$1", [b]))[0]
        .status,
      "Active",
    );
    await db.query(
      "UPDATE sessions SET expires_at=clock_timestamp()+interval '1 hour' WHERE token_hash='admin'",
    );
    await changeAccountStatus(db, "admin", b, "Inactive");
    assert.equal(
      await (await live("two.sites.example.test")).text(),
      "x".repeat(100),
    );
    await assert.rejects(
      changeDomainStatus(
        db,
        { kind: "dashboard", sessionHash: "owner" },
        d[1],
        "Removed",
      ),
    );
    await changeAccountStatus(db, "admin", b, "Active");
    assert.deepEqual(await accountUsage(db, b), {
      platform_domains: "1",
      custom_domains: "0",
      custom_subdomains: "0",
      retained_versions: "1",
      recorded_content_bytes: "9007199254741193",
    });
  } finally {
    if (app) app.kill("SIGTERM");
    if (mcp) mcp.kill("SIGTERM");
    if (db?.isInitialized) await db.destroy();
    try {
      execFileSync("pg_ctl", ["-D", dir, "-m", "immediate", "stop"], {
        stdio: "ignore",
      });
    } catch {}
    rmSync(dir, { recursive: true, force: true });
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
  }
});
