// Disconnected synthetic examples, not a Cloudflare client or evidence of provider behavior.
// https://developers.cloudflare.com/api/registrar/registrations/methods/check/
// https://developers.cloudflare.com/api/registrar/registrations/methods/create/
// https://developers.cloudflare.com/api/registrar/registrations/methods/get-registration-status/
// https://developers.cloudflare.com/api/registrar/registrations/methods/get/
// https://developers.cloudflare.com/api/resources/registrar_sandbox/
// https://developers.cloudflare.com/api/dns/records/
const { test } = require("node:test");
const assert = require("node:assert/strict");

const account = "0123456789abcdef0123456789abcdef";
const domain = "example.com";
const quote = {
  currency: "USD",
  registration_cost: "8.57",
  renewal_cost: "8.57",
};
const registrant = {
  email: "synthetic@example.test",
  phone: "+1.5555555555",
  postal_info: {
    name: "Example Person",
    address: {
      street: "123 Example Street",
      city: "Austin",
      state: "TX",
      postal_code: "78701",
      country_code: "US",
    },
  },
};
const envelope = (result) => ({
  success: true,
  errors: [],
  messages: [],
  result,
});
const checkReply = (item = {}) => ({
  status: 200,
  body: envelope({
    domains: [
      {
        name: domain,
        registrable: true,
        tier: "standard",
        pricing: quote,
        ...item,
      },
    ],
  }),
});
const workflow = (overrides = {}) => ({
  completed: true,
  context: { domain_name: domain },
  created_at: "2025-10-27T10:00:00Z",
  updated_at: "2025-10-27T10:00:03Z",
  state: "succeeded",
  links: {
    self: "https://untrusted.invalid/other/registration-status",
    resource: "https://untrusted.invalid/other",
  },
  ...overrides,
});
const registration = (overrides = {}) => ({
  domain_name: domain,
  status: "active",
  created_at: "2025-10-27T10:00:00Z",
  expires_at: "2026-10-27T10:00:00Z",
  auto_renew: false,
  locked: true,
  privacy_mode: "redaction",
  ...overrides,
});
const response = (status, result) => ({ status, body: envelope(result) });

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

function harness(
  transport,
  { account, mode, domain, quote, registrant, notBefore },
) {
  assert.match(account, /^[a-f0-9]{32}$/);
  assert.ok(["sandbox", "production"].includes(mode));
  assert.match(domain, /^[a-z0-9-]+\.(com|net)$/);
  const prefix = `/accounts/${account}/${mode === "sandbox" ? "registrar-sandbox" : "registrar"}`;
  const registrations = `${prefix}/registrations`;
  let dispatched = false;
  return {
    create() {
      if (dispatched) return "blocked";
      let check;
      try {
        check = transport.request("POST", `${prefix}/domain-check`, {
          domains: [domain],
        });
      } catch {
        return "blocked";
      }
      const entries = check?.body?.result?.domains;
      const item =
        Array.isArray(entries) && entries.length === 1 ? entries[0] : null;
      const price = item?.pricing;
      // Exact price strings and complete renewal pricing are conservative mock policy,
      // not a claim that Cloudflare enforces a quote or price cap at create time.
      const money = (value) =>
        typeof value === "string" && /^\d+\.\d{2}$/.test(value);
      if (
        check.status !== 200 ||
        check.body?.success !== true ||
        item?.name !== domain ||
        item.registrable !== true ||
        item.tier !== "standard" ||
        !money(price?.registration_cost) ||
        !money(price?.renewal_cost) ||
        price.currency !== quote.currency ||
        price.registration_cost !== quote.registration_cost ||
        price.renewal_cost !== quote.renewal_cost
      )
        return "blocked";
      dispatched = true;
      try {
        const reply = transport.request("POST", registrations, {
          domain_name: domain,
          years: 1,
          auto_renew: false,
          contacts: { registrant },
        });
        return [201, 202].includes(reply.status) && reply.body?.success === true
          ? "accepted"
          : "unresolved";
      } catch {
        return "unresolved";
      }
    },
    reconcile() {
      try {
        // Never follow result.links: use the explicitly selected account/mode/domain.
        const status = transport.request(
          "GET",
          `${registrations}/${domain}/registration-status`,
        );
        const resource = transport.request("GET", `${registrations}/${domain}`);
        const flow = status.body?.result;
        const item = resource.body?.result;
        const created = Date.parse(flow?.created_at);
        const updated = Date.parse(flow?.updated_at);
        const registered = Date.parse(item?.created_at);
        const expires = Date.parse(item?.expires_at);
        // The cutoff and cross-response agreement are defensive fixture assumptions;
        // timestamps and links do not prove ownership, causality, or account binding.
        if (
          status.status !== 200 ||
          status.body?.success !== true ||
          resource.status !== 200 ||
          resource.body?.success !== true ||
          flow?.state !== "succeeded" ||
          flow?.completed !== true ||
          flow?.context?.domain_name !== domain ||
          !Number.isFinite(created) ||
          !Number.isFinite(updated) ||
          created < notBefore ||
          updated < created ||
          item?.domain_name !== domain ||
          item?.status !== "active" ||
          !Number.isFinite(registered) ||
          registered < notBefore ||
          !Number.isFinite(expires) ||
          expires <= registered
        )
          return "unresolved";
        return "observed";
      } catch {
        return "unresolved";
      }
    },
  };
}

function routingReady(zones, records) {
  return (
    zones.length === 1 &&
    zones[0].account === account &&
    zones[0].name === domain &&
    records.length === 1 &&
    records[0].type === "A" &&
    records[0].name === domain &&
    records[0].content === "192.0.2.1" &&
    records[0].proxied === false
  );
}

const makeClient = (transport, mode = "sandbox") =>
  harness(transport, {
    account,
    mode,
    domain,
    quote,
    registrant,
    notBefore: Date.parse("2025-10-27T09:59:00Z"),
  });

for (const mode of ["sandbox", "production"]) {
  test(`${mode}: documented check/create envelopes and canonical reconciliation paths`, () => {
    const transport = recordingTransport([
      checkReply(),
      response(202, workflow({ completed: false, state: "in_progress" })),
      response(200, workflow()),
      response(200, registration()),
    ]);
    const client = makeClient(transport, mode);
    assert.equal(client.create(), "accepted");
    assert.equal(client.reconcile(), "observed");
    assert.equal(client.create(), "blocked");
    const prefix = `/accounts/${account}/${mode === "sandbox" ? "registrar-sandbox" : "registrar"}`;
    assert.deepEqual(transport.trace, [
      {
        method: "POST",
        path: `${prefix}/domain-check`,
        body: { domains: [domain] },
      },
      {
        method: "POST",
        path: `${prefix}/registrations`,
        body: {
          domain_name: domain,
          years: 1,
          auto_renew: false,
          contacts: { registrant },
        },
      },
      {
        method: "GET",
        path: `${prefix}/registrations/${domain}/registration-status`,
        body: undefined,
      },
      {
        method: "GET",
        path: `${prefix}/registrations/${domain}`,
        body: undefined,
      },
    ]);
  });
}

test("accepted 201/202 or lost response never triggers another create", () => {
  for (const reply of [
    response(201, workflow()),
    response(202, workflow({ completed: false, state: "in_progress" })),
    new Error("lost"),
  ]) {
    const transport = recordingTransport([checkReply(), reply]);
    const client = makeClient(transport);
    assert.equal(
      client.create(),
      reply instanceof Error ? "unresolved" : "accepted",
    );
    assert.equal(client.create(), "blocked");
    assert.equal(transport.trace.length, 2);
    assert.equal(
      transport.trace.filter(({ path }) => path.endsWith("/registrations"))
        .length,
      1,
    );
  }
});

test("documented check result controls dispatch; incomplete, premium or changed terms block", () => {
  const cases = [
    checkReply({ tier: "premium" }),
    checkReply({ registrable: false, reason: "domain_unavailable" }),
    checkReply({ pricing: { currency: "USD", registration_cost: "8.57" } }),
    checkReply({ pricing: { ...quote, registration_cost: "9.57" } }),
    checkReply({ pricing: { ...quote, renewal_cost: "9.57" } }),
    checkReply({ pricing: { ...quote, currency: "EUR" } }),
    checkReply({ name: "other.net" }),
    { status: 200, body: envelope({ domains: [] }) },
    { status: 500, body: { success: false } },
    new Error("check unreadable"),
  ];
  for (const reply of cases) {
    const transport = recordingTransport([reply]);
    assert.equal(makeClient(transport).create(), "blocked");
    assert.equal(transport.trace.length, 1);
    assert.ok(transport.trace[0].path.endsWith("/domain-check"));
  }
});

test("404, unreadable, stale and conflicting documented reads remain unresolved", () => {
  const goodStatus = response(200, workflow());
  const goodRegistration = response(200, registration());
  const cases = [
    [{ status: 404, body: { success: false, result: null } }, goodRegistration],
    [goodStatus, { status: 404, body: { success: false, result: null } }],
    [new Error("unreadable"), goodRegistration],
    [goodStatus, new Error("unreadable")],
    [
      response(200, workflow({ created_at: "2025-10-26T10:00:00Z" })),
      goodRegistration,
    ],
    [response(200, workflow({ updated_at: "invalid" })), goodRegistration],
    [
      response(200, workflow({ state: "in_progress", completed: false })),
      goodRegistration,
    ],
    [
      response(200, workflow({ context: { domain_name: "other.net" } })),
      goodRegistration,
    ],
    [goodStatus, response(200, registration({ domain_name: "other.net" }))],
    [goodStatus, response(200, registration({ status: "pending" }))],
    [goodStatus, { status: 200, body: null }],
  ];
  for (const replies of cases) {
    const transport = recordingTransport(replies);
    assert.equal(makeClient(transport).reconcile(), "unresolved");
    assert.ok(transport.trace.every(({ method }) => method === "GET"));
  }
});

test("fresh workflow cannot establish observation of a pre-intent registration", () => {
  const transport = recordingTransport([
    checkReply(),
    response(202, workflow({ completed: false, state: "in_progress" })),
    {
      status: 200,
      body: {
        success: true,
        errors: [],
        messages: [],
        result: {
          state: "succeeded",
          completed: true,
          context: { domain_name: "example.com" },
          created_at: "2025-10-27T10:00:00Z",
          updated_at: "2025-10-27T10:00:03Z",
          links: { self: "/other/status", resource: "/other/domain" },
        },
      },
    },
    {
      status: 200,
      body: {
        success: true,
        errors: [],
        messages: [],
        result: {
          domain_name: "example.com",
          status: "active",
          created_at: "2025-10-26T10:00:00Z",
          expires_at: "2026-10-26T10:00:00Z",
          auto_renew: false,
          locked: true,
          privacy_mode: "redaction",
        },
      },
    },
  ]);
  const client = makeClient(transport);
  assert.equal(client.create(), "accepted");
  assert.equal(client.reconcile(), "unresolved");
  assert.equal(client.create(), "blocked");
  const prefix = `/accounts/${account}/registrar-sandbox`;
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

test("lost create followed by 404 remains unresolved and cannot create again", () => {
  const transport = recordingTransport([
    checkReply(),
    new Error("lost"),
    { status: 404, body: { success: false } },
    { status: 404, body: { success: false } },
  ]);
  const client = makeClient(transport);
  assert.equal(client.create(), "unresolved");
  assert.equal(client.reconcile(), "unresolved");
  assert.equal(client.create(), "blocked");
  assert.deepEqual(
    transport.trace.map(({ method }) => method),
    ["POST", "POST", "GET", "GET"],
  );
});

test("synthetic routing requires exact zone and record evidence", () => {
  const zone = { account, name: domain };
  const record = {
    type: "A",
    name: domain,
    content: "192.0.2.1",
    proxied: false,
  };
  assert.equal(routingReady([zone], [record]), true);
  assert.equal(routingReady([], [record]), false);
  assert.equal(routingReady([zone, zone], [record]), false);
  assert.equal(routingReady([{ ...zone, account: "other" }], [record]), false);
  assert.equal(routingReady([zone], []), false);
  assert.equal(
    routingReady([zone], [{ ...record, content: "192.0.2.2" }]),
    false,
  );
});
