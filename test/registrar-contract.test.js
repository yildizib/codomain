// Synthetic, disconnected contract exercise. Paths are strings, never URLs.
// https://developers.cloudflare.com/api/registrar/registrations/
// https://developers.cloudflare.com/api/resources/registrar_sandbox/
// https://developers.cloudflare.com/api/dns/records/
const { test } = require("node:test");
const assert = require("node:assert/strict");

function recordingTransport(replies) {
  const trace = [];
  return {
    trace,
    request(method, path, body) {
      trace.push({ method, path, body });
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      assert.ok(reply, "fixture reply required");
      return reply;
    },
  };
}

function harness(transport, { account, mode, domain }) {
  assert.match(account, /^[a-f0-9]{32}$/);
  assert.ok(["sandbox", "production"].includes(mode));
  assert.match(domain, /^[a-z0-9-]+\.(com|net)$/);
  const prefix = `/accounts/${account}/${mode === "sandbox" ? "registrar-sandbox" : "registrar"}`;
  const registrations = `${prefix}/registrations`;
  let dispatched = false;
  return {
    check() {
      return transport.request("POST", `${prefix}/domain-check`, {
        domains: [domain],
      });
    },
    create({ premium, quotedPrice, currentPrice }) {
      if (dispatched || premium !== false || quotedPrice !== currentPrice)
        return "blocked";
      dispatched = true;
      try {
        const reply = transport.request("POST", registrations, { domain });
        return [201, 202].includes(reply.status) ? "accepted" : "unresolved";
      } catch {
        return "unresolved";
      }
    },
    reconcile() {
      const status = transport.request(
        "GET",
        `${registrations}/${domain}/registration-status`,
      );
      const registration = transport.request(
        "GET",
        `${registrations}/${domain}`,
      );
      // Synthetic freshness and consistency markers are harness assumptions, not API fields.
      if (
        status.status !== 200 ||
        registration.status !== 200 ||
        status.fixtureFresh !== true ||
        registration.fixtureFresh !== true ||
        status.fixtureState !== "complete" ||
        registration.fixtureDomain !== domain
      ) {
        return "unresolved";
      }
      return "observed";
    },
  };
}

function routingReady(zones, records, account, domain, address) {
  return (
    zones.length === 1 &&
    zones[0].account === account &&
    zones[0].name === domain &&
    records.length === 1 &&
    records[0].type === "A" &&
    records[0].name === domain &&
    records[0].content === address &&
    records[0].proxied === false
  );
}

const account = "0123456789abcdef0123456789abcdef";
const domain = "example.com";
const terms = { premium: false, quotedPrice: 10, currentPrice: 10 };

for (const mode of ["sandbox", "production"]) {
  test(`${mode} uses selected paths and ignores returned links`, () => {
    const transport = recordingTransport([
      { status: 200 },
      {
        status: 202,
        link: "https://untrusted.invalid/registrar/registrations/other.net",
      },
      { status: 200, fixtureFresh: true, fixtureState: "complete" },
      { status: 200, fixtureFresh: true, fixtureDomain: domain },
    ]);
    const client = harness(transport, { account, mode, domain });
    client.check();
    assert.equal(client.create(terms), "accepted");
    assert.equal(client.reconcile(), "observed");
    const prefix = `/accounts/${account}/${mode === "sandbox" ? "registrar-sandbox" : "registrar"}`;
    assert.deepEqual(
      transport.trace.map(({ method, path }) => [method, path]),
      [
        ["POST", `${prefix}/domain-check`],
        ["POST", `${prefix}/registrations`],
        ["GET", `${prefix}/registrations/${domain}/registration-status`],
        ["GET", `${prefix}/registrations/${domain}`],
      ],
    );
  });
}

test("accepted or lost create never dispatches again", () => {
  for (const reply of [
    { status: 201 },
    { status: 202 },
    new Error("lost response"),
  ]) {
    const transport = recordingTransport([reply]);
    const client = harness(transport, { account, mode: "sandbox", domain });
    assert.equal(
      client.create(terms),
      reply instanceof Error ? "unresolved" : "accepted",
    );
    assert.equal(client.create(terms), "blocked");
    assert.equal(transport.trace.length, 1);
  }
});

test("lost create and 404 reconciliation remain unresolved without another create", () => {
  const transport = recordingTransport([
    new Error("lost response"),
    { status: 404 },
    { status: 404 },
  ]);
  const client = harness(transport, { account, mode: "sandbox", domain });
  assert.equal(client.create(terms), "unresolved");
  assert.equal(client.reconcile(), "unresolved");
  assert.equal(client.create(terms), "blocked");
  assert.deepEqual(
    transport.trace.map(({ method }) => method),
    ["POST", "GET", "GET"],
  );
});

test("premium and repriced requests do not dispatch", () => {
  const transport = recordingTransport([]);
  const client = harness(transport, { account, mode: "sandbox", domain });
  assert.equal(client.create({ ...terms, premium: true }), "blocked");
  assert.equal(client.create({ ...terms, currentPrice: 11 }), "blocked");
  assert.equal(transport.trace.length, 0);
});

test("missing, stale and conflicting readbacks stay unresolved", () => {
  const goodStatus = {
    status: 200,
    fixtureFresh: true,
    fixtureState: "complete",
  };
  const goodRegistration = {
    status: 200,
    fixtureFresh: true,
    fixtureDomain: domain,
  };
  for (const [status, registration] of [
    [{ status: 404 }, goodRegistration],
    [goodStatus, { status: 404 }],
    [{ ...goodStatus, fixtureFresh: false }, goodRegistration],
    [{ ...goodStatus, fixtureState: "pending" }, goodRegistration],
    [goodStatus, { ...goodRegistration, fixtureDomain: "other.net" }],
  ]) {
    const transport = recordingTransport([status, registration]);
    assert.equal(
      harness(transport, { account, mode: "sandbox", domain }).reconcile(),
      "unresolved",
    );
    assert.ok(transport.trace.every(({ method }) => method === "GET"));
  }
});

test("routing requires exact synthetic zone and record evidence", () => {
  const zone = { account, name: domain };
  const record = {
    type: "A",
    name: domain,
    content: "192.0.2.1",
    proxied: false,
  };
  const ready = (zones, records) =>
    routingReady(zones, records, account, domain, "192.0.2.1");
  assert.equal(ready([zone], [record]), true);
  assert.equal(ready([], [record]), false);
  assert.equal(ready([zone, zone], [record]), false);
  assert.equal(ready([{ ...zone, account: "other" }], [record]), false);
  assert.equal(ready([zone], []), false);
  assert.equal(ready([zone], [{ ...record, content: "192.0.2.2" }]), false);
});
