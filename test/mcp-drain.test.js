const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, fork } = require("node:child_process");
const { createHash, randomBytes } = require("node:crypto");
const { once } = require("node:events");
const {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} = require("node:fs");
const http = require("node:http");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { database } = require("../build/database");

const host = "127.0.0.1";
const contents = Buffer.from("<h1>Upload drain fixture</h1>");
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const dependencyCloses = ["settings-close", "database-close"];

async function waitFor(description, find) {
  const deadline = performance.now() + 8000;
  do {
    const value = find();
    if (value) return value;
    await delay(20);
  } while (performance.now() < deadline);
  assert.fail(`Timed out waiting for ${description}`);
}

async function fixture(t, gates) {
  const root = mkdtempSync(join(tmpdir(), "cdmcp-"));
  const pg = join(root, "pg");
  const quarantine = join(root, "quarantine");
  const url = `postgresql://postgres@localhost/postgres?host=${encodeURIComponent(root)}&port=5432`;
  const db = database().setOptions({ url });
  let pgStarted = false;
  let child;
  let closed;
  const requests = new Set();
  t.after(async () => {
    for (const req of requests) req.destroy();
    if (child) {
      child.kill("SIGKILL");
      await closed;
    }
    if (db.isInitialized) await db.destroy();
    if (pgStarted) execFileSync("pg_ctl", ["-D", pg, "stop", "-m", "fast"]);
    rmSync(root, { recursive: true, force: true });
  });
  mkdirSync(quarantine, { mode: 0o700 });
  execFileSync("initdb", [
    "-D",
    pg,
    "-A",
    "trust",
    "-U",
    "postgres",
    "--no-locale",
  ]);
  execFileSync("pg_ctl", [
    "-D",
    pg,
    "-o",
    `-h '' -k '${root}' -p 5432`,
    "-l",
    join(pg, "log"),
    "-w",
    "start",
  ]);
  pgStarted = true;
  await db.initialize();
  await db.runMigrations({ transaction: "all" });
  const [account] = await db.query(
    "INSERT INTO accounts(email,password_hash,registration_ip,verified_at) VALUES ('mcp-drain@example.test','unused','192.0.2.1',now()) RETURNING id",
  );
  const [site] = await db.query(
    "INSERT INTO sites(account_id,name) VALUES ($1,'fixture') RETURNING id",
    [account.id],
  );
  const token = randomBytes(32).toString("hex");
  const [credential] = await db.query(
    "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Active') RETURNING id",
    [account.id, sha256(token)],
  );
  child = fork(join(__dirname, "../build/mcp.js"), {
    execArgv: ["--require", join(__dirname, "fixtures/observe-mcp-drain.js")],
    env: {
      PATH: process.env.PATH,
      NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE,
      DATABASE_URL: url,
      PUBLIC_ORIGIN: "https://service.example.test",
      QUARANTINE_ROOT: quarantine,
      MCP_PORT: "0",
      MCP_LISTEN_HOST: host,
      MCP_FIXTURE_GATES: JSON.stringify(gates),
    },
    silent: true,
  });
  let diagnostics = "";
  child.stderr.on("data", (chunk) => {
    diagnostics += chunk;
  });
  child.stdout.resume();
  const events = [];
  child.on("message", (event) => events.push(event));
  closed = once(child, "close");
  const event = (name) =>
    waitFor(name, () => events.find((item) => item.event === name));
  const { port } = await event("listen");

  function request(method, path, headers = {}) {
    const req = http.request({
      host,
      port,
      method,
      path,
      agent: false,
      headers: {
        Authorization: `Bearer ${token}`,
        ...headers,
      },
    });
    requests.add(req);
    const response = new Promise((resolve, reject) => {
      req.on("response", (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString(),
          }),
        );
      });
      req.on("error", reject);
    });
    // Aborted requests are asserted via their socket and database effects.
    response.catch(() => {});
    req.once("close", () => requests.delete(req));
    return { req, response };
  }
  function post(message) {
    const { req, response } = request("POST", "/mcp", {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
    });
    req.end(JSON.stringify(message));
    return { req, response };
  }
  function tool(id, key) {
    return {
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: {
        name: "upload_start",
        arguments: {
          site_id: site.id,
          request_key: key,
          files: [
            {
              path: "index.html",
              size: contents.length,
              sha256: sha256(contents),
            },
          ],
        },
      },
    };
  }
  function put(file) {
    return request("PUT", file, { "Content-Length": contents.length });
  }
  async function stop() {
    assert.equal(child.kill("SIGTERM"), true);
    await event("signal");
  }
  async function exit(code) {
    assert.deepEqual(await closed, [code, null], diagnostics);
    assert.deepEqual(
      events
        .map(({ event }) => event)
        .filter((name) => dependencyCloses.includes(name)),
      dependencyCloses,
    );
    return diagnostics;
  }
  function assertDraining() {
    assert.equal(child.exitCode, null);
    assert.equal(child.signalCode, null);
    assert.equal(
      events.some(({ event }) => dependencyCloses.includes(event)),
      false,
    );
  }
  function release(name, fail = false) {
    child.send({ release: name, fail });
  }
  async function audit(action) {
    return db.query(
      "SELECT outcome,resource_id FROM customer_activity_observations WHERE credential_id=$1 AND action=$2 ORDER BY id",
      [credential.id, action],
    );
  }
  return {
    db,
    quarantine,
    event,
    request,
    post,
    tool,
    put,
    stop,
    exit,
    assertDraining,
    release,
    audit,
    eventNames: () => events.map(({ event }) => event),
  };
}

function results(response) {
  assert.equal(response.status, 200);
  assert.match(response.headers["content-type"], /^text\/event-stream/);
  return response.body
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice(6)));
}

const resultData = ({ result }) => JSON.parse(result.content[0].text);
const slotPath = ({ files }) => new URL(files[0].url).pathname;

async function partialTransfer(f, key) {
  const upload = resultData(results(await f.post(f.tool(1, key)).response)[0]);
  const transfer = f.put(slotPath(upload));
  transfer.req.write(contents.subarray(0, 1));
  await waitFor("partial upload bytes", () =>
    readdirSync(f.quarantine).some(
      (file) =>
        file.endsWith(".tmp") &&
        statSync(join(f.quarantine, file), { throwIfNoEntry: false })?.size ===
          1,
    ),
  );
  return { upload, ...transfer };
}

async function rejectFixtureWrite(db, trigger) {
  await db.query(`
    CREATE FUNCTION mcp_fixture_reject_write() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'MCP fixture rejected this write';
    END;
    $$`);
  await db.query(trigger);
}

function assertCloseOrder(f, settlement) {
  const events = f.eventNames();
  assert.equal(
    events.filter((event) => event === "server-close-start").length,
    1,
  );
  assert.deepEqual(
    events.filter((event) => [settlement, ...dependencyCloses].includes(event)),
    [settlement, ...dependencyCloses],
  );
}

test(
  "MCP drains a disconnected callback before closing its dependencies",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["tool:disconnected"]);
    const detached = f.post(f.tool(1, "disconnected"));
    await f.event("waiting:tool:disconnected");
    detached.req.destroy();
    await f.event("transport-close");
    await f.stop();
    f.assertDraining();
    f.release("tool:disconnected");
    await f.event("committed:disconnected");
    await f.exit(0);
    assert.deepEqual(
      await f.db.query(
        "SELECT u.request_key,f.path,f.ready,h.new_state,h.source FROM upload_sessions u JOIN upload_files f ON f.upload_id=u.id JOIN upload_history h ON h.upload_id=u.id",
      ),
      [
        {
          request_key: "disconnected",
          path: "index.html",
          ready: false,
          new_state: "Open",
          source: "mcp",
        },
      ],
    );
  },
);

test(
  "MCP preserves connected batch results and rejects new tool admission",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["tool:connected", "validate:late"]);

    const batch = f.post([f.tool(2, "connected"), f.tool(3, "late")]);
    await f.event("waiting:tool:connected");
    await f.event("waiting:validate:late");
    const idleStream = f.request("GET", "/mcp", {
      Accept: "text/event-stream",
    });
    const streamHeaders = once(idleStream.req, "response");
    idleStream.req.end();
    assert.equal((await streamHeaders)[0].statusCode, 200);
    await f.stop();
    assert.equal((await f.post(f.tool(4, "new")).response).status, 503);
    assert.deepEqual(await f.db.query("SELECT id FROM upload_sessions"), []);
    f.assertDraining();

    f.release("validate:late");
    f.release("tool:connected");
    const replies = results(await batch.response);
    const connected = resultData(replies.find(({ id }) => id === 2));
    assert.equal(replies.find(({ id }) => id === 3).result.isError, true);
    assert.equal((await idleStream.response).status, 200);
    await f.exit(0);
    const uploads = await f.db.query(
      "SELECT u.id,u.request_key,f.path,f.ready,h.new_state,h.source FROM upload_sessions u JOIN upload_files f ON f.upload_id=u.id JOIN upload_history h ON h.upload_id=u.id ORDER BY u.request_key",
    );
    assert.deepEqual(
      uploads.map(({ id, ...upload }) => upload),
      [
        {
          request_key: "connected",
          path: "index.html",
          ready: false,
          new_state: "Open",
          source: "mcp",
        },
      ],
    );
    assert.equal(uploads[0].id, connected.uploadId);
  },
);

test(
  "MCP drains an admitted upload PUT through file, slot and audit",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["audit:upload_transfer:success"]);
    const upload = resultData(
      results(await f.post(f.tool(1, "complete")).response)[0],
    );
    const path = slotPath(upload);
    const transfer = f.put(path);
    transfer.req.write(contents.subarray(0, 1));
    await waitFor("partial upload file", () =>
      readdirSync(f.quarantine).some(
        (file) =>
          file.endsWith(".tmp") &&
          statSync(join(f.quarantine, file), { throwIfNoEntry: false })
            ?.size === 1,
      ),
    );
    await f.stop();
    const refused = f.put(path);
    refused.req.end(contents);
    assert.equal((await refused.response).status, 503);
    f.assertDraining();
    assert.deepEqual(await f.db.query("SELECT ready FROM upload_files"), [
      { ready: false },
    ]);
    transfer.req.end(contents.subarray(1));
    await f.event("waiting:audit:upload_transfer:success");
    f.assertDraining();
    assert.deepEqual(await f.audit("upload_transfer"), []);
    f.release("audit:upload_transfer:success");
    assert.equal((await transfer.response).status, 204);
    await f.exit(0);
    const filename = `${upload.uploadId}-${upload.files[0].fileId}`;
    assert.deepEqual(readdirSync(f.quarantine), [filename]);
    assert.deepEqual(readFileSync(join(f.quarantine, filename)), contents);
    assert.deepEqual(await f.db.query("SELECT ready FROM upload_files"), [
      { ready: true },
    ]);
    assert.deepEqual(await f.audit("upload_transfer"), [
      { outcome: "success", resource_id: upload.uploadId },
    ]);
  },
);

test(
  "MCP drains an interrupted upload through cleanup and failure audit",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["audit:upload_transfer:failed"]);
    const upload = resultData(
      results(await f.post(f.tool(1, "interrupt")).response)[0],
    );
    const transfer = f.put(slotPath(upload));
    transfer.req.write(contents.subarray(0, 1));
    await waitFor("partial upload file", () =>
      readdirSync(f.quarantine).some((file) => file.endsWith(".tmp")),
    );
    await f.stop();
    transfer.req.destroy();
    await f.event("waiting:audit:upload_transfer:failed");
    f.assertDraining();
    f.release("audit:upload_transfer:failed");
    await f.exit(0);
    assert.deepEqual(readdirSync(f.quarantine), []);
    assert.deepEqual(await f.db.query("SELECT ready FROM upload_files"), [
      { ready: false },
    ]);
    assert.deepEqual(await f.audit("upload_transfer"), [
      { outcome: "failed", resource_id: null },
    ]);
  },
);

test(
  "MCP drains an admitted initialization observation after disconnect",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["audit:connection:success"]);
    const initialization = f.post({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "fixture", version: "1" },
      },
    });
    await f.event("waiting:audit:connection:success");
    initialization.req.destroy();
    await f.stop();
    assert.equal((await f.post(f.tool(2, "new")).response).status, 503);
    f.assertDraining();
    f.release("audit:connection:success");
    await f.exit(0);
    assert.deepEqual(await f.audit("connection"), [
      { outcome: "success", resource_id: null },
    ]);
  },
);

test(
  "MCP settles already admitted authentication without starting a late callback",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["authenticate"]);
    const call = f.post(f.tool(1, "auth-pending"));
    await f.event("waiting:authenticate");
    await f.stop();
    f.assertDraining();
    f.release("authenticate");
    assert.equal((await call.response).status, 503);
    await f.exit(0);
    assert.deepEqual(await f.db.query("SELECT id FROM upload_sessions"), []);
  },
);

test(
  "MCP reports an unexpectedly rejected admitted callback as a failed drain",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["tool:reject"]);
    const call = f.post(f.tool(1, "reject"));
    await f.event("waiting:tool:reject");
    await f.stop();
    f.assertDraining();
    f.release("tool:reject", true);
    assert.equal(results(await call.response)[0].result.isError, true);
    assert.match(await f.exit(1), /An MCP operation failed during shutdown/);
    assert.deepEqual(await f.db.query("SELECT id FROM upload_sessions"), []);
  },
);

test(
  "MCP preserves the failed PUT response and fails the drain when a slot write fails",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["mark-slot-ready"]);
    await rejectFixtureWrite(
      f.db,
      `
      CREATE TRIGGER mcp_fixture_reject_slot_update
      BEFORE UPDATE OF ready ON upload_files FOR EACH ROW
      EXECUTE FUNCTION mcp_fixture_reject_write()`,
    );
    const transfer = await partialTransfer(f, "slot-write-failure");
    await f.stop();
    transfer.req.end(contents.subarray(1));
    await f.event("waiting:mark-slot-ready");
    f.assertDraining();
    f.release("mark-slot-ready");
    const response = await transfer.response;
    assert.equal(response.status, 400);
    assert.equal(response.body, "Transfer failed");
    assert.match(await f.exit(1), /An MCP operation failed during shutdown/);
    const filename = `${transfer.upload.uploadId}-${transfer.upload.files[0].fileId}`;
    assert.deepEqual(readdirSync(f.quarantine), [filename]);
    assert.deepEqual(readFileSync(join(f.quarantine, filename)), contents);
    assert.deepEqual(await f.db.query("SELECT ready FROM upload_files"), [
      { ready: false },
    ]);
    assert.deepEqual(await f.audit("upload_transfer"), [
      { outcome: "failed", resource_id: null },
    ]);
  },
);

test(
  "MCP preserves the successful PUT response and fails the drain when the audit INSERT fails",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["audit:upload_transfer:success"]);
    await rejectFixtureWrite(
      f.db,
      `
      CREATE TRIGGER mcp_fixture_reject_transfer_audit
      BEFORE INSERT ON customer_activity_observations FOR EACH ROW
      WHEN (NEW.action = 'upload_transfer')
      EXECUTE FUNCTION mcp_fixture_reject_write()`,
    );
    const transfer = await partialTransfer(f, "audit-write-failure");
    await f.stop();
    transfer.req.end(contents.subarray(1));
    await f.event("waiting:audit:upload_transfer:success");
    f.assertDraining();
    f.release("audit:upload_transfer:success");
    assert.equal((await transfer.response).status, 204);
    const diagnostics = await f.exit(1);
    assert.match(diagnostics, /Customer activity observation failed/);
    assert.match(diagnostics, /An MCP operation failed during shutdown/);
    const filename = `${transfer.upload.uploadId}-${transfer.upload.files[0].fileId}`;
    assert.deepEqual(readdirSync(f.quarantine), [filename]);
    assert.deepEqual(readFileSync(join(f.quarantine, filename)), contents);
    assert.deepEqual(await f.db.query("SELECT ready FROM upload_files"), [
      { ready: true },
    ]);
    assert.deepEqual(await f.audit("upload_transfer"), []);
  },
);

test(
  "MCP drains a rejected PUT after its temporary file and audit settle",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["audit:upload_transfer:failed"]);
    const transfer = await partialTransfer(f, "digest-mismatch");
    await f.stop();
    transfer.req.end(Buffer.alloc(contents.length - 1, "x"));
    await f.event("waiting:audit:upload_transfer:failed");
    f.assertDraining();
    f.release("audit:upload_transfer:failed");
    const response = await transfer.response;
    assert.equal(response.status, 400);
    assert.equal(response.body, "Transfer failed");
    await f.exit(0);
    assert.deepEqual(readdirSync(f.quarantine), []);
    assert.deepEqual(await f.db.query("SELECT ready FROM upload_files"), [
      { ready: false },
    ]);
    assert.deepEqual(await f.audit("upload_transfer"), [
      { outcome: "failed", resource_id: null },
    ]);
  },
);

test(
  "MCP fails the drain when a rejected PUT cannot record its failure audit",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["audit:upload_transfer:failed"]);
    await rejectFixtureWrite(
      f.db,
      `CREATE TRIGGER mcp_fixture_reject_failed_audit
      BEFORE INSERT ON customer_activity_observations FOR EACH ROW
      WHEN (NEW.action = 'upload_transfer' AND NEW.outcome = 'failed')
      EXECUTE FUNCTION mcp_fixture_reject_write()`,
    );
    const transfer = await partialTransfer(f, "failure-audit");
    await f.stop();
    transfer.req.end(Buffer.alloc(contents.length - 1, "x"));
    await f.event("waiting:audit:upload_transfer:failed");
    f.assertDraining();
    f.release("audit:upload_transfer:failed");
    const response = await transfer.response;
    assert.equal(response.status, 400);
    assert.equal(response.body, "Transfer failed");
    assert.match(await f.exit(1), /Customer activity observation failed/);
    assert.deepEqual(readdirSync(f.quarantine), []);
    assert.deepEqual(await f.db.query("SELECT ready FROM upload_files"), [
      { ready: false },
    ]);
    assert.deepEqual(await f.audit("upload_transfer"), []);
  },
);

test(
  "MCP fails the drain when interrupted PUT cleanup cannot remove the partial file",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["unlink-temporary"]);
    const transfer = await partialTransfer(f, "cleanup-failure");
    await f.stop();
    transfer.req.destroy();
    await f.event("waiting:unlink-temporary");
    f.assertDraining();
    f.release("unlink-temporary", true);
    assert.match(await f.exit(1), /An MCP operation failed during shutdown/);
    const files = readdirSync(f.quarantine);
    assert.equal(files.length, 1);
    assert.match(files[0], /^\..+\.tmp$/);
    assert.deepEqual(
      readFileSync(join(f.quarantine, files[0])),
      contents.subarray(0, 1),
    );
    assert.deepEqual(await f.db.query("SELECT ready FROM upload_files"), [
      { ready: false },
    ]);
    assert.deepEqual(await f.audit("upload_transfer"), [
      { outcome: "failed", resource_id: null },
    ]);
  },
);

test(
  "MCP joins a delayed response-triggered server close before ending the drain",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["server-close"]);
    const response = await f.post({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    }).response;
    assert.ok(
      results(response)[0].result.tools.some(
        ({ name }) => name === "upload_start",
      ),
    );
    await f.event("waiting:server-close");
    await f.stop();
    f.assertDraining();
    f.release("server-close");
    await f.exit(0);
    assertCloseOrder(f, "server-close-settled");
  },
);

test(
  "MCP reports a rejected response-triggered server close through the drain",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["server-close"]);
    const response = await f.post({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    }).response;
    assert.ok(results(response)[0].result.tools.length > 0);
    await f.event("waiting:server-close");
    await f.stop();
    f.assertDraining();
    f.release("server-close", true);
    assert.match(await f.exit(1), /MCP server close failed/);
    assertCloseOrder(f, "server-close-rejected");
  },
);

test(
  "MCP closes a disconnected response only after its transport connects",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["server-connect"]);
    const call = f.post(f.tool(1, "disconnected-during-connect"));
    await f.event("waiting:server-connect");
    call.req.destroy();
    await f.event("response-close");
    await f.stop();
    f.assertDraining();
    assert.equal(f.eventNames().includes("server-close-start"), false);
    f.release("server-connect");
    await f.exit(0);
    assertCloseOrder(f, "server-close-settled");
    const events = f.eventNames();
    assert.ok(
      events.indexOf("server-connected") < events.indexOf("server-close-start"),
    );
    assert.equal(
      events.filter((event) => event === "transport-close").length,
      1,
    );
    assert.deepEqual(await f.db.query("SELECT id FROM upload_sessions"), []);
  },
);

test(
  "MCP attempts all dependency teardown after a remaining stream's server close rejects",
  { timeout: 30000 },
  async (t) => {
    const f = await fixture(t, ["server-close", "settings-close"]);
    const stream = f.request("GET", "/mcp", { Accept: "text/event-stream" });
    const streamHeaders = once(stream.req, "response");
    stream.req.end();
    assert.equal((await streamHeaders)[0].statusCode, 200);
    await f.stop();
    await f.event("waiting:server-close");
    f.assertDraining();
    f.release("server-close", true);
    await assert.rejects(stream.response);
    await f.event("waiting:settings-close");
    f.release("settings-close", true);
    const diagnostics = await f.exit(1);
    assert.match(diagnostics, /MCP server close failed/);
    assert.match(diagnostics, /MCP settings close failed/);
    assertCloseOrder(f, "server-close-rejected");
  },
);
