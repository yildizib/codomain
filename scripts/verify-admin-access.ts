import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const run = process.env.CODOMAIN_VERIFICATION_RUN;
const origin = process.env.CODOMAIN_PANEL_ORIGIN;
if (
  !run?.startsWith("codomain-check-") ||
  !origin?.startsWith("http://localhost:")
)
  throw new Error("Run only against disposable Compose services.");

const plugin = spawnSync("docker", ["compose", "version"], { stdio: "ignore" });
const compose = plugin.status === 0 ? "docker" : "docker-compose";
const args = [
  ...(compose === "docker" ? ["compose"] : []),
  "-p",
  run,
  "-f",
  "deployment/local/compose.yml",
];
function ctl(command: string[], input?: string) {
  return execFileSync(compose, [...args, ...command], {
    encoding: "utf8",
    input,
    timeout: 60_000,
    stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const cli = ["exec", "-T", "worker", "node"];
const token = ctl([...cli, "apps/worker/dist/admin-bootstrap.js"]);
assert.match(token, /^[A-Za-z0-9_-]{43}$/);
const email =
  process.env.CODOMAIN_VERIFY_SUPPORT_ADMIN_EMAIL ??
  `admin-${randomUUID()}@example.test`;
const password = "FixtureAdmin123";
const smtp = {
  connection: { kind: "local" },
  sender: { name: "Codomain", address: "codomain@example.test" },
  connectionTimeoutMs: 3000,
} as const;

function browser() {
  const jar = new Map<string, string>();
  return {
    async call(path: string, body?: object, csrfToken?: string) {
      const response = await fetch(`${origin}/api/v1/${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          Origin: origin!,
          Cookie: Array.from(jar, ([name, value]) => `${name}=${value}`).join(
            "; ",
          ),
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        body: body ? JSON.stringify(body) : null,
        signal: AbortSignal.timeout(15_000),
      });
      for (const header of response.headers.getSetCookie()) {
        const pair = header.split(";")[0] ?? "";
        const separator = pair.indexOf("=");
        const name = pair.slice(0, separator);
        const value = pair.slice(separator + 1);
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
      return response;
    },
  };
}

const setup = browser();
const other = browser();
assert.equal(
  (await setup.call("account/login", { email, password })).status,
  503,
);
const claim = await Promise.all([
  setup.call("admin/setup/claim", { token }),
  other.call("admin/setup/claim", { token }),
]);
assert.deepEqual(claim.map(({ status }) => status).sort(), [200, 401]);
const owner = claim[0]?.status === 200 ? setup : other;
assert.equal((await owner.call("admin/session")).status, 401);
assert.equal((await owner.call("account/session")).status, 401);
const input = { email, password, language: "en", smtp };
const prepared = await owner.call("admin/setup/prepare", input);
assert.equal(prepared.status, 200);
assert.deepEqual(await prepared.json(), { status: "code-sent" });

const seen = new Set<string>();
async function readMail(recipient: string, subject: string) {
  const search = await fetch(
    `${origin}/development/mail/api/v1/search?query=${encodeURIComponent(`to:${recipient}`)}`,
    { signal: AbortSignal.timeout(5000) },
  );
  assert.equal(search.status, 200);
  const { messages } = (await search.json()) as {
    messages: { ID: string; Subject: string }[];
  };
  const message = messages.find(
    ({ ID, Subject }) => !seen.has(ID) && Subject === subject,
  );
  assert.ok(message);
  seen.add(message.ID);
  const response = await fetch(
    `${origin}/development/mail/api/v1/message/${encodeURIComponent(message.ID)}`,
    { signal: AbortSignal.timeout(5000) },
  );
  assert.equal(response.status, 200);
  return (await response.json()) as { Text: string; HTML: string };
}
async function codeFromMail(
  recipient = email,
  subject = "Codomain administrator verification code",
) {
  const { Text } = await readMail(recipient, subject);
  const code = /^\D+(\d{6})\b/.exec(Text)?.[1];
  assert.ok(code);
  return code;
}
const setupCode = await codeFromMail();
const finish = await Promise.all([
  owner.call("admin/setup/finish", { code: setupCode }),
  owner.call("admin/setup/finish", { code: setupCode }),
]);
assert.deepEqual(finish.map(({ status }) => status).sort(), [200, 401]);
const complete = finish.find(({ status }) => status === 200);
assert.ok(complete);
const { recoveryCodes } = (await complete.json()) as {
  recoveryCodes: string[];
};
assert.equal(new Set(recoveryCodes).size, 10);
assert.equal((await owner.call("admin/session")).status, 401);
assert.equal((await owner.call("admin/setup/claim", { token })).status, 401);

const login = await owner.call("admin/login", { email, password });
assert.equal(login.status, 200);
assert.deepEqual(await login.json(), { status: "otp-required" });
assert.equal((await owner.call("admin/session")).status, 401);
const resend = await owner.call("admin/login/resend", {});
assert.equal(resend.status, 429);
assert.ok(Number(resend.headers.get("Retry-After")) > 0);
const loginCode = await codeFromMail();
assert.equal(
  (await owner.call("admin/login/verify", { code: loginCode })).status,
  200,
);
assert.equal((await owner.call("admin/session")).status, 200);
assert.equal((await owner.call("account/session")).status, 401);
const template = { template: "reset-password", language: "tr" };
const templatePreviewPath = "admin/mail/templates/preview";
const templateTestPath = "admin/mail/templates/test";
assert.equal((await browser().call(templatePreviewPath, template)).status, 401);
assert.equal(
  (
    await owner.call(templateTestPath, {
      ...template,
      to: "third-party@example.test",
    })
  ).status,
  400,
);
const templatePreview = await owner.call(templatePreviewPath, template);
assert.equal(templatePreview.status, 200);
const preview = (await templatePreview.json()) as {
  subject: string;
  text: string;
  html: string;
};
assert.equal(preview.subject, "Codomain parolanızı sıfırlayın");
assert.match(
  preview.text,
  /https:\/\/example\.invalid\/account#action=reset-password&token=example/,
);
const testDelivery = await owner.call(templateTestPath, template);
assert.equal(testDelivery.status, 200);
assert.deepEqual(await testDelivery.json(), { status: "sent" });
const testMessage = await readMail(email, `[Sınama] ${preview.subject}`);
const normalizedPart = (part: string) => part.replaceAll("\r\n", "\n").trim();
assert.equal(normalizedPart(testMessage.Text), normalizedPart(preview.text));
assert.equal(normalizedPart(testMessage.HTML), normalizedPart(preview.html));
console.log(
  "PASS: Turkish template preview matches both SMTP test parts sent to the verified administrator.",
);
const draftsPath = "admin/announcements";
const versionsPath = "admin/announcements/versions";
const content = {
  severity: "maintenance",
  translations: {
    en: { title: "Maintenance", body: "Brief interruption." },
    tr: { title: "Bakım", body: "Kısa kesinti." },
  },
};
assert.equal((await browser().call(draftsPath)).status, 401);
assert.equal(
  (await browser().call(draftsPath, { action: "create", content })).status,
  401,
);
const createdDraft = await owner.call(draftsPath, {
  action: "create",
  content,
});
assert.equal(createdDraft.status, 200);
const draft = (await createdDraft.json()) as { id: string; version: number };
assert.equal(draft.version, 1);
const commands = ["warning", "critical"].map((severity) => ({
  action: "edit",
  id: draft.id,
  expectedVersion: 1,
  content: { ...content, severity },
}));
const edits = await Promise.all(
  commands.map((command) => owner.call(draftsPath, command)),
);
assert.deepEqual(edits.map(({ status }) => status).sort(), [200, 409]);
const rollback = await owner.call(draftsPath, {
  action: "rollback",
  id: draft.id,
  expectedVersion: 2,
  version: 1,
});
assert.equal(rollback.status, 200);
const rolledBack = (await rollback.json()) as {
  version: number;
  content: unknown;
};
assert.equal(rolledBack.version, 3);
assert.deepEqual(rolledBack.content, content);
const versions = await owner.call(versionsPath, { id: draft.id });
assert.equal(versions.status, 200);
assert.deepEqual(
  ((await versions.json()) as { version: number }[]).map(
    ({ version }) => version,
  ),
  [2, 1],
);
const drafts = await owner.call(draftsPath);
assert.equal(drafts.status, 200);
assert.deepEqual(
  ((await drafts.json()) as { id: string; version: number }[]).find(
    ({ id }) => id === draft.id,
  ),
  rolledBack,
);
console.log(
  "PASS: announcement drafts enforce administrator access, reject stale concurrent edits and preserve revision history on rollback.",
);
const accountsRoute = "admin/accounts";
const changeRoute = "admin/accounts/change";
const listAdministrators = async () => {
  const response = await owner.call(accountsRoute);
  assert.equal(response.status, 200);
  return (await response.json()) as {
    id: string;
    email: string;
    verifiedAt: string | null;
  }[];
};
assert.equal((await browser().call(accountsRoute)).status, 401);
const primary = (await listAdministrators()).find(
  (account) => account.email === email,
);
assert.ok(primary);
assert.equal(
  (await owner.call(changeRoute, { id: primary.id, action: "disable" })).status,
  409,
);
const secondEmail = `admin-${randomUUID()}@example.test`;
assert.equal(
  (
    await owner.call(accountsRoute, {
      email: secondEmail,
      password,
      language: "en",
    })
  ).status,
  200,
);
const pending = (await listAdministrators()).find(
  (account) => account.email === secondEmail,
);
assert.ok(pending && pending.verifiedAt === null);
assert.equal(
  (await owner.call(changeRoute, { id: primary.id, action: "delete" })).status,
  409,
);
const second = browser();
assert.equal(
  (await second.call("admin/login", { email: secondEmail, password })).status,
  200,
);
assert.equal((await second.call("admin/session")).status, 401);
const secondCode = await codeFromMail(secondEmail);
const activation = await second.call("admin/login/verify", {
  code: secondCode,
});
assert.equal(activation.status, 200);
const activated = (await activation.json()) as { recoveryCodes: string[] };
assert.equal(new Set(activated.recoveryCodes).size, 10);
assert.equal(
  (await second.call("admin/login/verify", { code: secondCode })).status,
  401,
);
assert.equal((await second.call("admin/session")).status, 200);
const restorePreview = {
  target: {
    scope: "version",
    accountId: randomUUID(),
    siteId: randomUUID(),
    versionId: randomUUID(),
  },
  point: randomUUID(),
  backupManifestSha256: "a".repeat(64),
  previewSha256: "b".repeat(64),
  currentAccountPresent: null,
  sites: [],
  expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
};
const otherRestorePreview = {
  ...restorePreview,
  backupManifestSha256: "c".repeat(64),
  previewSha256: "d".repeat(64),
};
ctl(
  [
    ...cli,
    "--input-type=module",
    "-e",
    `
  import { readFile } from "node:fs/promises";
  import { createRequire } from "node:module";
  import { writeScopedRestorePreview } from "./modules/operations/dist/composition.js";
  const { Redis } = createRequire(new URL("./apps/worker/package.json", import.meta.url))("ioredis");
  const redis = new Redis({ host: process.env.CODOMAIN_REDIS_HOST });
  try {
    for (const preview of JSON.parse(await readFile("/dev/stdin", "utf8"))) {
      await writeScopedRestorePreview(redis, preview.previewSha256, JSON.stringify(preview));
    }
  } finally {
    redis.disconnect();
  }
`,
  ],
  JSON.stringify([restorePreview, otherRestorePreview]),
);
const lookup = { previewSha256: restorePreview.previewSha256 };
assert.equal(
  (await browser().call("admin/recovery/preview", lookup)).status,
  401,
);
const verifiedPreview = await second.call("admin/recovery/preview", lookup);
assert.equal(verifiedPreview.status, 200);
assert.equal(verifiedPreview.headers.get("Cache-Control"), "no-store");
assert.deepEqual(await verifiedPreview.json(), restorePreview);
const restoreCommand = {
  kind: "scoped-restore",
  target: restorePreview.target,
  backupManifestSha256: restorePreview.backupManifestSha256,
  previewSha256: restorePreview.previewSha256,
  reason: "Verify a scoped recovery fixture",
};
const changedRestoreCommands = [
  {
    ...restoreCommand,
    target: { ...restoreCommand.target, accountId: randomUUID() },
  },
  {
    ...restoreCommand,
    target: { ...restoreCommand.target, siteId: randomUUID() },
  },
  {
    ...restoreCommand,
    target: { ...restoreCommand.target, versionId: randomUUID() },
  },
  {
    ...restoreCommand,
    target: { scope: "account", accountId: restoreCommand.target.accountId },
  },
  {
    ...restoreCommand,
    backupManifestSha256: otherRestorePreview.backupManifestSha256,
  },
  { ...restoreCommand, previewSha256: otherRestorePreview.previewSha256 },
];
for (const command of changedRestoreCommands) {
  assert.equal(
    (await second.call("admin/actions/begin", { command, password })).status,
    401,
  );
}
const restoreBegin = await second.call("admin/actions/begin", {
  command: restoreCommand,
  password,
});
assert.equal(restoreBegin.status, 200);
const { challengeId: restoreChallengeId } = await restoreBegin.json();
const restoreCode = await codeFromMail(
  secondEmail,
  "Codomain administrative action confirmation code",
);
const restoreProof = {
  command: restoreCommand,
  challengeId: restoreChallengeId,
  code: restoreCode,
};
for (const command of [
  ...changedRestoreCommands,
  {
    ...restoreCommand,
    backupManifestSha256: otherRestorePreview.backupManifestSha256,
    previewSha256: otherRestorePreview.previewSha256,
  },
]) {
  assert.equal(
    (await second.call("admin/actions/confirm", { ...restoreProof, command }))
      .status,
    401,
  );
}
assert.equal(
  (await owner.call("admin/actions/confirm", restoreProof)).status,
  401,
);
const restoreGrant = await second.call("admin/actions/confirm", restoreProof);
assert.equal(restoreGrant.status, 200);
const { restoreAuthorization } = await restoreGrant.json();
assert.match(restoreAuthorization.id, /^[a-f0-9-]{36}$/);
assert.equal(
  (await second.call("admin/actions/confirm", restoreProof)).status,
  401,
);
const queue = (statement: string) =>
  ctl([
    ...cli,
    "--input-type=module",
    "-e",
    `
  import { createRequire } from "node:module";
  import { awaitScopedRestoreRequest, offerScopedRestore } from "./modules/operations/dist/composition.js";
  const { Redis } = createRequire(new URL("./apps/worker/package.json", import.meta.url))("ioredis");
  const redis = new Redis({ host: process.env.CODOMAIN_REDIS_HOST });
  const preview = ${JSON.stringify(restorePreview.previewSha256)};
  try {
    ${statement}
  } finally {
    redis.disconnect();
  }
`,
  ]);
const restoreRequest = {
  command: restoreCommand,
  authorizationId: restoreAuthorization.id,
  requestId: randomUUID(),
};
const applyRoute = "admin/recovery/apply";
assert.equal((await browser().call(applyRoute, restoreRequest)).status, 401);
assert.equal((await second.call(applyRoute, restoreRequest)).status, 409);
assert.equal(
  queue("console.log(await offerScopedRestore(redis, preview));"),
  "true",
);
assert.equal((await owner.call(applyRoute, restoreRequest)).status, 409);
for (const change of [
  { command: { ...restoreCommand, reason: "Another reason" } },
  { authorizationId: randomUUID() },
])
  assert.equal(
    (await second.call(applyRoute, { ...restoreRequest, ...change })).status,
    409,
  );
const applied = await Promise.all(
  [randomUUID(), randomUUID()].map(async (requestId) => ({
    requestId,
    response: await second.call(applyRoute, { ...restoreRequest, requestId }),
  })),
);
assert.deepEqual(
  applied.map(({ response }) => response.status).sort(),
  [200, 409],
);
const accepted = applied.find(({ response }) => response.status === 200)!;
assert.deepEqual(await accepted.response.json(), { status: "queued" });
const restoreStatus = async (session: typeof second, requestId: string) =>
  (await session.call("admin/recovery/status", { requestId })).json();
assert.deepEqual(await restoreStatus(second, accepted.requestId), {
  status: "queued",
});
assert.deepEqual(await restoreStatus(owner, accepted.requestId), {
  status: "unknown",
});
const received = JSON.parse(
  queue(
    "console.log(await awaitScopedRestoreRequest(redis, preview, Date.now()));",
  ),
);
const { adminId, version, sessionDigest, ...forwarded } = received;
assert.deepEqual(forwarded, {
  ...restoreRequest,
  requestId: accepted.requestId,
});
assert.match(adminId, /^[a-f0-9-]{36}$/);
assert.equal(typeof version, "number");
assert.match(sessionDigest, /^[a-f0-9]{64}$/);
console.log(
  "Scoped recovery request: no waiting Worker, another session, changed input and a second submission were refused; one request reached the Worker without a session token.",
);
console.log(
  "Scoped recovery: verified preview, exact target/manifest/preview OTP binding, session ownership and single use passed.",
);
assert.equal(
  (await owner.call(changeRoute, { id: pending.id, action: "disable" })).status,
  200,
);
assert.equal((await second.call("admin/session")).status, 401);
assert.equal(
  (await owner.call(changeRoute, { id: pending.id, action: "enable" })).status,
  200,
);
assert.equal((await second.call("admin/session")).status, 401);
assert.equal(
  (await owner.call(changeRoute, { id: pending.id, action: "delete" })).status,
  200,
);
assert.equal(
  (await listAdministrators()).some((account) => account.id === pending.id),
  false,
);
console.log(
  "PASS: independent administrators, first email verification, one-time recovery codes, last-admin protection, and session invalidation.",
);
const retention = "admin/notification-retention";
assert.equal((await browser().call(retention)).status, 401);
assert.equal((await browser().call(retention, { days: 180 })).status, 401);
assert.deepEqual(await (await owner.call(retention)).json(), { days: 90 });
assert.equal((await owner.call(retention, { days: 0 })).status, 400);
assert.deepEqual(await (await owner.call(retention, { days: 180 })).json(), {
  days: 180,
});
assert.deepEqual(await (await owner.call(retention)).json(), { days: 180 });
assert.deepEqual(await (await owner.call(retention, { days: 90 })).json(), {
  days: 90,
});
assert.equal((await browser().call("admin/smtp", smtp)).status, 401);
assert.equal((await owner.call("admin/smtp", {})).status, 400);
assert.equal(
  (
    await owner.call("admin/smtp", {
      ...smtp,
      connection: {
        kind: "external",
        host: "smtp-test.invalid",
        port: 465,
        transport: "tls",
      },
    })
  ).status,
  503,
);
const unchangedSmtpHealth = await owner.call("admin/health");
assert.equal(unchangedSmtpHealth.status, 200);
assert.equal(
  (await unchangedSmtpHealth.json()).smtpConfiguration.status,
  "available",
);
const replacement = await owner.call("admin/smtp", {
  ...smtp,
  sender: { ...smtp.sender, name: "Codomain replacement fixture" },
});
assert.equal(replacement.status, 200);
assert.deepEqual(await replacement.json(), { status: "changed" });
assert.equal((await browser().call("admin/mail/quota")).status, 401);
assert.equal(
  (await browser().call("admin/mail/quota/resend", { ids: [randomUUID()] }))
    .status,
  401,
);
const mailPolicyRoute = "admin/mail/delivery-policy";
const defaultMailPolicy = {
  retryMinutes: [1, 5, 15, 30, 60],
  retentionMonths: 6,
};
assert.deepEqual(
  await (await owner.call(mailPolicyRoute)).json(),
  defaultMailPolicy,
);
const mailPolicy = { retryMinutes: [2, 7], retentionMonths: 3 };
try {
  assert.equal(
    (await owner.call(mailPolicyRoute, { ...mailPolicy, retryMinutes: [0] }))
      .status,
    400,
  );
  assert.equal((await owner.call(mailPolicyRoute, mailPolicy)).status, 200);
  assert.deepEqual(
    await (await owner.call(mailPolicyRoute)).json(),
    mailPolicy,
  );
  assert.deepEqual(
    await (
      await owner.call("admin/mail/quota/resend", { ids: [randomUUID()] })
    ).json(),
    { queued: [] },
  );
} finally {
  assert.equal(
    (await owner.call(mailPolicyRoute, defaultMailPolicy)).status,
    200,
  );
}
assert.equal((await browser().call("admin/health")).status, 401);
const healthResponse = await owner.call("admin/health");
assert.equal(healthResponse.status, 200);
const health = await healthResponse.json();
assert.equal(health.database.status, "available");
assert.equal(health.redis.status, "available");
assert.equal(health.api.status, "available");
assert.equal(health.mcp.status, "available");
assert.equal(health.smtpConfiguration.status, "available");
for (const service of ["web", "gateway", "worker", "scanner"])
  assert.equal(health[service].status, "available", service);

const window = {
  startsAt: new Date(Date.now() - 1000).toISOString(),
  endsAt: new Date(Date.now() + 60_000).toISOString(),
  description: { en: "Maintenance fixture", tr: "Bakım testi" },
};
for (const surface of ["landing", "registration", "dashboard"] as const) {
  assert.equal(
    (await owner.call("admin/maintenance", { surface, window })).status,
    200,
  );
  try {
    const response: Response =
      surface === "landing"
        ? await fetch(origin, { headers: { "Accept-Language": "tr" } })
        : surface === "registration"
          ? await owner.call("account/register", {})
          : await fetch(`${origin}/account`, {
              headers: { "Accept-Language": "tr" },
            });
    assert.equal(response.status, 503);
    assert.match(response.headers.get("Retry-After") ?? "", /^[1-9]\d*$/);
    assert.match(
      await response.text(),
      surface === "registration" ? /Maintenance fixture/ : /Bakım testi/,
    );
    assert.equal((await owner.call("admin/session")).status, 200);
  } finally {
    assert.equal(
      (await owner.call("admin/maintenance", { surface, window: null })).status,
      200,
    );
  }
}

function probe(url: URL, method: string, host?: string, body?: string) {
  return new Promise<{
    status: number | undefined;
    retryAfter: string | undefined;
    text: string;
  }>((resolve, reject) => {
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    const call = request(
      url,
      {
        method,
        ca: process.env.CODOMAIN_MCP_CA,
        headers: {
          "Accept-Language": "tr",
          ...(host && { Host: host }),
          ...(body && { "Content-Type": "application/json" }),
        },
      },
      (response) => {
        response.setEncoding("utf8");
        let text = "";
        response.on("data", (chunk: string) => {
          text += chunk;
        });
        response.once("end", () =>
          resolve({
            status: response.statusCode,
            retryAfter: response.headers["retry-after"],
            text,
          }),
        );
        response.once("error", reject);
      },
    );
    call.setTimeout(5000, () =>
      call.destroy(new Error("Maintenance probe timed out.")),
    );
    call.once("error", reject);
    call.end(body);
  });
}

const mcpOrigin = process.env.CODOMAIN_MCP_ORIGIN;
assert.ok(mcpOrigin?.startsWith("https://localhost:"));
assert.ok(process.env.CODOMAIN_MCP_CA);
const mcpUrl = new URL("/mcp", mcpOrigin);
const fixtureSite = randomUUID();
const suffix = process.env.CODOMAIN_SITE_SUFFIX ?? "codomain.test";
const liveHost = `maintenance.${suffix}`;
const draftHost = `draft-${"a".repeat(48)}.${liveHost}`;
const previewHost = `pr-${"b".repeat(48)}.${liveHost}`;
const landing = new URL("/", origin);
const uploadUrl = new URL(
  `/mcp/upload/${fixtureSite}/${randomUUID()}/${"0".repeat(64)}`,
  mcpOrigin,
);
const publish = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name: "version_publish", arguments: {} },
});
const checks = [
  ["live", () => probe(landing, "GET", liveHost)],
  [
    "draft-preview",
    () => probe(landing, "GET", draftHost),
    () => probe(landing, "GET", previewHost),
  ],
  ["mcp", () => probe(mcpUrl, "POST", undefined, publish)],
  ["uploads", () => probe(uploadUrl, "PUT")],
  [
    "publishing",
    () => probe(mcpUrl, "POST", undefined, publish),
    () =>
      probe(
        new URL(`/api/v1/sites/${fixtureSite}/publication`, origin),
        "POST",
        undefined,
        "{}",
      ),
  ],
] as const;
for (const [surface, ...requests] of checks) {
  assert.equal(
    (await owner.call("admin/maintenance", { surface, window })).status,
    200,
  );
  try {
    for (const request of requests) {
      const response = await request();
      assert.equal(response.status, 503, surface);
      assert.match(response.retryAfter ?? "", /^[1-9]\d*$/);
      assert.match(response.text, /Bakım testi/);
    }
    const unaffectedHost = surface === "live" ? draftHost : liveHost;
    assert.equal((await probe(landing, "GET", unaffectedHost)).status, 404);
    assert.equal((await owner.call("admin/session")).status, 200);
  } finally {
    assert.equal(
      (await owner.call("admin/maintenance", { surface, window: null })).status,
      200,
    );
  }
}

const fixtureAccountId = randomUUID();
const fixtureEmail = `restricted-${randomUUID()}@example.test`;
const failedMailId = randomUUID();
const latestAttemptId = randomUUID();
const earlierAttemptId = randomUUID();
const failedStorageMailId = randomUUID();
const removedLimitMailId = randomUUID();
ctl([
  ...cli,
  "--input-type=module",
  "-e",
  `
import { createWorkerDatabase } from "./apps/worker/dist/database.js";
import { randomUUID } from "node:crypto";
import { passwordIdentitySecurity } from "./modules/identity/dist/composition.js";
const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const [id, email, mailId, storageMailId, siteMailId, latestAttemptId, earlierAttemptId] = process.argv.slice(1);
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  await database.getRepository("PasswordAccount").insert({
    id, email, sessionVersion: 0, language: "tr", termsVersion: "fixture",
    passwordHash: await passwordIdentitySecurity.hashPassword("FixtureCustomer123"),
    privacyVersion: "fixture", acceptedAt: new Date(), verifiedAt: new Date(),
  });
  await database.getRepository("TrafficPolicy").insert({
    scope: "account", ownerId: id, month, model: "pool", poolLimit: "1000",
  });
  await database.getRepository("TrafficMonth").insert({
    scope: "account", ownerId: id, month, confirmedBytes: "1000", topUpBytes: "0", notifiedThrough: 100,
  });
  await database.getRepository("QuotaNotificationMail").insert({
    id: mailId, accountId: id, state: "failed", attempt: 2, operationId: latestAttemptId,
    quota: { resource: "traffic", scope: "pool", siteId: null, threshold: 100, usedBytes: "1000", limitBytes: "1000" },
    createdAt: now, nextAttemptAt: now, updatedAt: now,
  });
  await database.getRepository("QuotaMailAttempt").insert(
    [earlierAttemptId, latestAttemptId].map((attemptId, retryCount) => ({
      attemptId, mailId, recipient: email, language: "tr", type: "quota-exhausted",
      status: "failed", retryCount, startedAt: new Date(now.getTime() - (1 - retryCount) * 60_000),
      finishedAt: now, error: "smtp-rejected", responseCode: 550,
      messageId: "<" + attemptId + "@codomain.test>",
    })),
  );
  const siteId = randomUUID();
  const blobId = randomUUID();
  await database.getRepository("Site").insert({
    id: siteId, accountId: id, name: "Storage fixture", nameKey: "storage fixture",
    createdAt: now, state: "offline",
  });
  await database.getRepository("SignInActivity").insert({
    id: randomUUID(), accountId: id, method: "password", outcome: "success",
    recordedAt: now, ip: "127.0.0.1", device: "Fixture", browser: "Fixture",
    deviceKey: "fixture",
  });
  await database.getRepository("SiteActivity").insert({
    id: randomUUID(), accountId: id, siteId, channel: "mcp",
    action: "site.created", occurredAt: now,
  });
  await database.getRepository("HostnameClaim").insert({ label: "storage-resend-fixture", siteId, reserved: false });
  await database.getRepository("VerifiedBlob").insert({
    id: blobId, accountId: id, sha256: "d".repeat(64), size: 85,
  });
  await database.getRepository("FileReference").insert(["first.txt", "second.txt"].map(path => ({
    snapshotId: randomUUID(), path, siteId, accountId: id, blobId,
  })));
  await database.getRepository("StorageLimit").insert({ scope: "account", ownerId: id, bytes: 110 });
  await database.getRepository("CustomerNotificationPreference").insert({
    accountId: id, type: "quota-warning", channel: "email", enabled: false,
  });
  await database.getRepository("CustomerNotificationPreference").insert([
    { accountId: id, type: "announcement", channel: "dashboard", enabled: false },
    { accountId: id, type: "announcement", channel: "email", enabled: true },
  ]);
  await database.getRepository("QuotaNotificationMail").insert([storageMailId, siteMailId].map((idOfMail) => ({
    id: idOfMail, accountId: id, state: "failed", attempt: 1,
    quota: {
      resource: "storage", scope: idOfMail === storageMailId ? "pool" : "site",
      siteId: idOfMail === storageMailId ? null : siteId,
      threshold: 80, usedBytes: "500", limitBytes: "100",
    },
    createdAt: now, nextAttemptAt: now, updatedAt: now,
  })));
} finally {
  await database.destroy();
}
`,
  fixtureAccountId,
  fixtureEmail,
  failedMailId,
  failedStorageMailId,
  removedLimitMailId,
  latestAttemptId,
  earlierAttemptId,
]);
const audiencePath = "admin/announcements/audience";
const recent = {
  from: new Date(Date.now() - 300_000).toISOString(),
  through: new Date(Date.now() + 300_000).toISOString(),
};
const audience = {
  accounts: [randomUUID()],
  emails: [fixtureEmail.toUpperCase()],
  statuses: ["active"],
  languages: ["tr"],
  registered: recent,
  lastSignIn: recent,
  sites: { min: 1, max: 1 },
  activeSites: { min: 0, max: 0 },
  minimumStoragePercent: 75,
  minimumTrafficPercent: 95,
  usedMcpSince: recent.from,
};
assert.equal((await browser().call(audiencePath, audience)).status, 401);
const audiencePreview = await owner.call(audiencePath, audience);
assert.equal(audiencePreview.status, 200);
assert.deepEqual(await audiencePreview.json(), {
  matched: 1,
  dashboard: 0,
  email: 1,
  sample: [
    {
      accountId: fixtureAccountId,
      email: fixtureEmail,
      status: "active",
      language: "tr",
      dashboardEnabled: false,
      emailEnabled: true,
    },
  ],
});
const audienceMismatch = await owner.call(audiencePath, {
  ...audience,
  minimumStoragePercent: 80,
});
assert.equal(audienceMismatch.status, 200);
assert.deepEqual(await audienceMismatch.json(), {
  matched: 0,
  dashboard: 0,
  email: 0,
  sample: [],
});
console.log(
  "PASS: announcement audience combines identity, usage and activity filters and counts each channel independently.",
);
const customer = browser();
const customerLogin = await customer.call("account/login", {
  email: fixtureEmail,
  password: "FixtureCustomer123",
});
assert.equal(customerLogin.status, 200);
const { csrfToken } = (await customerLogin.json()) as { csrfToken: string };
assert.ok(csrfToken);
const dashboard = "account/announcements";
assert.deepEqual(await (await customer.call(dashboard)).json(), []);
assert.equal(
  (
    await customer.call(
      "account/notification-preferences",
      { type: "announcement", channel: "dashboard", enabled: true },
      csrfToken,
    )
  ).status,
  200,
);
const scheduledInput = {
  id: draft.id,
  version: 3,
  startsAt: new Date(Date.now() + 6000).toISOString(),
  endsAt: new Date(Date.now() + 60_000).toISOString(),
  targeting: "static",
  audience: { accounts: [fixtureAccountId], languages: ["tr"] },
  channels: ["dashboard", "email"],
  placements: ["notification", "banner", "modal"],
  dismissible: { banner: true, modal: false },
};
const schedulePath = `${draftsPath}/schedule`;
assert.equal((await browser().call(schedulePath, scheduledInput)).status, 401);
const scheduled = await owner.call(schedulePath, scheduledInput);
assert.equal(scheduled.status, 200);
assert.equal(
  ((await scheduled.json()) as { frozenRecipients: number }).frozenRecipients,
  1,
);
assert.equal((await owner.call(schedulePath, scheduledInput)).status, 409);
assert.deepEqual(await (await customer.call(dashboard)).json(), []);
assert.equal(
  (await customer.call("account/profile", { language: "en" }, csrfToken))
    .status,
  200,
);
async function waitForAnnouncement(id: string) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await customer.call(dashboard);
    assert.equal(response.status, 200);
    const rows = (await response.json()) as {
      id: string;
      title: string;
      readAt: string | null;
      dismissedPlacements: string[];
    }[];
    const row = rows.find((entry) => entry.id === id);
    if (row) return row;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.fail("The announcement did not appear in the customer Dashboard.");
}
assert.equal(
  (await waitForAnnouncement(draft.id)).title,
  content.translations.en.title,
);
const interaction = { id: draft.id, version: 3 };
assert.equal(
  (await customer.call(dashboard, { ...interaction, action: "view" })).status,
  403,
);
assert.equal(
  (
    await customer.call(
      dashboard,
      { ...interaction, action: "dismiss", placement: "modal" },
      csrfToken,
    )
  ).status,
  404,
);
assert.equal(
  (
    await customer.call(
      dashboard,
      { ...interaction, action: "read" },
      csrfToken,
    )
  ).status,
  200,
);
assert.equal(
  (
    await customer.call(
      dashboard,
      { ...interaction, action: "dismiss", placement: "banner" },
      csrfToken,
    )
  ).status,
  200,
);
const viewed = await waitForAnnouncement(draft.id);
assert.ok(viewed.readAt);
assert.deepEqual(viewed.dismissedPlacements, ["banner"]);
for (let attempt = 0; attempt < 40; attempt++) {
  try {
    const delivered = await readMail(
      fixtureEmail,
      content.translations.en.title,
    );
    assert.match(delivered.Text, /Brief interruption\./);
    assert.match(delivered.HTML, /Brief interruption\./);
    break;
  } catch (error) {
    if (attempt === 39) throw error;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
console.log(
  "PASS: scheduled static announcement keeps the frozen audience, uses the current language, and delivers matching Dashboard and email content.",
);
const managePath = `${draftsPath}/manage`;
const reportPath = `${draftsPath}/report`;
const csvPath = `${draftsPath}/report.csv?id=${draft.id}`;
const revision4 = {
  ...content,
  translations: {
    en: { title: "Maintenance revised", body: "Updated timing." },
    tr: null,
  },
};
assert.equal(
  (
    await owner.call(draftsPath, {
      action: "edit",
      id: draft.id,
      expectedVersion: 3,
      content: revision4,
    })
  ).status,
  200,
);
assert.equal(
  (
    await owner.call(managePath, {
      id: draft.id,
      version: 4,
      action: "apply-version",
    })
  ).status,
  200,
);
const revised = await waitForAnnouncement(draft.id);
assert.equal(revised.title, revision4.translations.en.title);
assert.deepEqual(revised.dismissedPlacements, ["banner"]);
assert.ok(revised.readAt);
assert.equal(
  (
    await owner.call(managePath, {
      id: draft.id,
      version: 4,
      action: "resurface",
    })
  ).status,
  200,
);
const resurfaced = await waitForAnnouncement(draft.id);
assert.deepEqual(resurfaced.dismissedPlacements, []);
assert.ok(resurfaced.readAt);
assert.equal(
  (
    await owner.call(managePath, {
      id: draft.id,
      version: 4,
      action: "mark-unread",
    })
  ).status,
  200,
);
assert.equal((await waitForAnnouncement(draft.id)).readAt, null);
assert.equal((await browser().call(reportPath, { id: draft.id })).status, 401);
type Report = {
  targets: number;
  dashboardDelivered: number;
  readRate: number;
  emailSent: number;
  emailPending: number;
  breakdown: {
    version: number;
    language: string;
    reads: number;
    emailSent: number;
  }[];
};
async function reportFor(id: string): Promise<Report> {
  const response = await owner.call(reportPath, { id });
  assert.equal(response.status, 200);
  return (await response.json()) as Report;
}
const beforeResend = await reportFor(draft.id);
assert.equal(beforeResend.targets, 1);
assert.equal(beforeResend.dashboardDelivered, 1);
assert.equal(beforeResend.readRate, 1);
assert.equal(beforeResend.emailSent + beforeResend.emailPending, 1);
assert.deepEqual(
  await (
    await owner.call(managePath, {
      id: draft.id,
      version: 4,
      action: "resend-email",
    })
  ).json(),
  { affected: 1 },
);
let afterResend = await reportFor(draft.id);
for (let attempt = 0; afterResend.emailSent !== 2 && attempt < 40; attempt++) {
  await new Promise((resolve) => setTimeout(resolve, 250));
  afterResend = await reportFor(draft.id);
}
assert.equal(afterResend.emailSent, 2);
assert.match(
  (await readMail(fixtureEmail, revision4.translations.en.title)).Text,
  /Updated timing\./,
);
assert.ok(
  afterResend.breakdown.some(
    ({ version, language, reads, emailSent }) =>
      version === 3 && language === "en" && reads === 1 && emailSent === 1,
  ),
);
assert.ok(
  afterResend.breakdown.some(
    ({ version, language, emailSent }) =>
      version === 4 && language === "en" && emailSent === 1,
  ),
);
assert.equal((await customer.call(csvPath)).status, 401);
const csv = await owner.call(csvPath);
assert.equal(csv.status, 200);
assert.match(csv.headers.get("Content-Type") ?? "", /text\/csv/);
const recipientCsv = await csv.text();
assert.ok(
  recipientCsv.includes(`${fixtureAccountId},dashboard,3,en,available,`),
);
assert.ok(recipientCsv.includes(`${fixtureAccountId},email,4,en,sent,,,`));
assert.ok(!recipientCsv.includes("Updated timing"));
console.log(
  "PASS: Dashboard revision, resurface and unread actions preserve history without sending email; explicit resend and CSV report both versions.",
);
const dynamicDraft = await owner.call(draftsPath, {
  action: "create",
  content: {
    ...content,
    translations: {
      en: { title: "Dynamic notice", body: "Only opted-in channels." },
      tr: null,
    },
  },
});
assert.equal(dynamicDraft.status, 200);
const { id: dynamicId } = (await dynamicDraft.json()) as { id: string };
const dynamicSchedule = await owner.call(schedulePath, {
  ...scheduledInput,
  id: dynamicId,
  version: 1,
  targeting: "dynamic",
  startsAt: new Date(Date.now() + 5000).toISOString(),
  endsAt: new Date(Date.now() + 60_000).toISOString(),
});
assert.equal(dynamicSchedule.status, 200);
assert.equal(
  ((await dynamicSchedule.json()) as { frozenRecipients: number | null })
    .frozenRecipients,
  null,
);
assert.equal(
  (
    await customer.call(
      "account/notification-preferences",
      { type: "announcement", channel: "email", enabled: false },
      csrfToken,
    )
  ).status,
  200,
);
assert.equal(
  (await customer.call("account/profile", { language: "tr" }, csrfToken))
    .status,
  200,
);
assert.equal((await waitForAnnouncement(dynamicId)).title, "Dynamic notice");
const dynamicDelivery = ctl([
  ...cli,
  "--input-type=module",
  "-e",
  `
import { createWorkerDatabase } from "./apps/worker/dist/database.js";
const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const [announcementId, accountId] = process.argv.slice(1);
  const recipient = await database.getRepository("AnnouncementRecipient").findOneByOrFail({ announcementId, accountId });
  console.log(JSON.stringify({ dashboard: Boolean(recipient.dashboardAt), email: recipient.emailOperationId }));
} finally {
  await database.destroy();
}
`,
  dynamicId,
  fixtureAccountId,
]);
assert.deepEqual(JSON.parse(dynamicDelivery), { dashboard: true, email: null });
console.log(
  "PASS: dynamic scheduling uses send-time targeting and respects an email opt-out added after scheduling.",
);
async function trafficResendFlags() {
  const response = await owner.call("admin/mail/quota");
  assert.equal(response.status, 200);
  const history = (await response.json()) as {
    attemptId: string;
    mailId: string;
    resendable: boolean;
  }[];
  return history
    .filter(({ mailId }) => mailId === failedMailId)
    .map(({ attemptId, resendable }) => [attemptId, resendable]);
}
assert.deepEqual(await trafficResendFlags(), [
  [latestAttemptId, true],
  [earlierAttemptId, false],
]);
const resendPath = "admin/mail/quota/resend";
const resends = await Promise.all([
  owner.call(resendPath, { ids: [failedMailId, failedMailId] }),
  owner.call(resendPath, { ids: [failedMailId] }),
]);
assert.ok(resends.every((response) => response.status === 200));
const resendResults = await Promise.all(
  resends.map(
    async (response) => (await response.json()) as { queued: string[] },
  ),
);
assert.deepEqual(
  resendResults.flatMap(({ queued }) => queued),
  [failedMailId],
);
assert.deepEqual(await trafficResendFlags(), [
  [latestAttemptId, false],
  [earlierAttemptId, false],
]);
console.log(
  "PASS: quota history only offers the latest failed attempt and withdraws it after resend.",
);
const outcomes = ctl([
  ...cli,
  "--input-type=module",
  "-e",
  `
import { createWorkerDatabase } from "./apps/worker/dist/database.js";
const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const [mailId, email] = process.argv.slice(1);
  const admin = await database.getRepository("AdminAccount").findOneByOrFail({ email });
  const entries = await database.getRepository("AdminAudit").findBy({ actor: admin.id, action: "mail.quota.resend" });
  console.log(JSON.stringify(entries.filter(row => row.details?.mailId === mailId).map(row => row.outcome).sort()));
} finally {
  await database.destroy();
}
`,
  failedMailId,
  email,
]);
assert.deepEqual(JSON.parse(outcomes), ["denied", "succeeded"]);
async function resendStorage(ids: string[]) {
  const response = await owner.call(resendPath, { ids });
  assert.equal(response.status, 200);
  return (await response.json()) as { queued: string[] };
}
assert.deepEqual(await resendStorage([failedStorageMailId]), { queued: [] });
function updateStorageFixture(
  action: "enable-email" | "lower-limit" | "read-evidence",
) {
  return ctl([
    ...cli,
    "--input-type=module",
    "-e",
    `
import { createWorkerDatabase } from "./apps/worker/dist/database.js";
const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const [action, accountId, mailId, email] = process.argv.slice(1);
  if (action === "enable-email")
    await database.getRepository("CustomerNotificationPreference").update(
      { accountId, type: "quota-warning", channel: "email" }, { enabled: true },
    );
  else if (action === "lower-limit")
    await database.getRepository("StorageLimit").update({ scope: "account", ownerId: accountId }, { bytes: 100 });
  else {
    const admin = await database.getRepository("AdminAccount").findOneByOrFail({ email });
    const audit = await database.getRepository("AdminAudit").findBy({ actor: admin.id, action: "mail.quota.resend" });
    const deliveries = await database.getRepository("QuotaNotificationMail").findBy({ accountId });
    console.log(JSON.stringify({
      outcomes: audit.filter(row => row.details?.mailId === mailId).map(row => row.outcome).sort(),
      originalState: deliveries.find(row => row.id === mailId).state,
      replacements: deliveries.filter(row => row.id !== mailId && row.quota.resource === "storage" && row.quota.scope === "pool").map(row => row.quota),
    }));
  }
} finally {
  await database.destroy();
}
`,
    action,
    fixtureAccountId,
    failedStorageMailId,
    email,
  ]);
}
updateStorageFixture("enable-email");
assert.deepEqual(await resendStorage([failedStorageMailId]), { queued: [] });
updateStorageFixture("lower-limit");
const storageResends = await Promise.all([
  resendStorage([failedStorageMailId, removedLimitMailId]),
  resendStorage([failedStorageMailId]),
]);
assert.deepEqual(
  storageResends.flatMap(({ queued }) => queued),
  [failedStorageMailId],
);
assert.deepEqual(JSON.parse(updateStorageFixture("read-evidence")), {
  outcomes: ["denied", "denied", "denied", "succeeded"],
  originalState: "resent",
  replacements: [
    {
      resource: "storage",
      scope: "pool",
      siteId: null,
      threshold: 80,
      usedBytes: "85",
      limitBytes: "100",
    },
  ],
});
console.log(
  "PASS: audited storage quota resends recheck current deduplicated usage, scope limits and email preferences.",
);
const restricted = {
  accountId: fixtureAccountId,
  reason: "Verify local administrative enforcement",
};
assert.equal(
  (
    await owner.call("admin/suspensions", {
      ...restricted,
      action: "suspend",
      endsAt: null,
    })
  ).status,
  200,
);
const directoryAnonymous = browser();
const topUpRequestId = randomUUID();
const topUpBody = {
  requestId: topUpRequestId,
  target: { scope: "account", accountId: fixtureAccountId },
  bytes: 1000,
  reason: "Verify the audited traffic top-up",
};
for (const who of [directoryAnonymous, customer]) {
  for (const path of [
    "admin/customers",
    `admin/customers/${fixtureAccountId}`,
    "admin/audit",
  ])
    assert.equal((await who.call(path)).status, 401, path);
  assert.equal(
    (await who.call("admin/traffic-top-ups", topUpBody)).status,
    401,
  );
}
type DirectoryPage = {
  customers: { id: string; email: string; state: string; siteCount: number }[];
  nextCursor: string | null;
};
async function directory(query: string) {
  const response = await owner.call(`admin/customers?${query}`);
  assert.equal(response.status, 200, query);
  return (await response.json()) as DirectoryPage;
}
const found = await directory(
  `search=${encodeURIComponent("RESTRICTED-")}&state=suspended`,
);
assert.deepEqual(
  found.customers.map(({ id, email: address, state, siteCount }) => ({
    id,
    address,
    state,
    siteCount,
  })),
  [
    {
      id: fixtureAccountId,
      address: fixtureEmail,
      state: "suspended",
      siteCount: 1,
    },
  ],
);
for (const wildcard of ["%", "_", "%%"])
  assert.deepEqual(
    (await directory(`search=${encodeURIComponent(wildcard)}`)).customers,
    [],
    wildcard,
  );
assert.ok(
  !(await directory("state=active&limit=100")).customers.some(
    ({ id }) => id === fixtureAccountId,
  ),
);
assert.ok(
  !(await directory("state=pending-deletion&limit=100")).customers.some(
    ({ id }) => id === fixtureAccountId,
  ),
);
const walked: string[] = [];
for (let cursor = ""; walked.length < 200;) {
  const page = await directory(`limit=1${cursor && `&cursor=${cursor}`}`);
  assert.ok(page.customers.length <= 1);
  walked.push(...page.customers.map(({ id }) => id));
  if (!page.nextCursor) break;
  cursor = page.nextCursor;
}
assert.equal(new Set(walked).size, walked.length);
assert.deepEqual(
  (await directory("limit=100")).customers.map(({ id }) => id),
  walked,
);
assert.ok(walked.includes(fixtureAccountId));
assert.equal((await owner.call("admin/customers?limit=101")).status, 400);
assert.equal((await owner.call("admin/customers?cursor=bad!")).status, 400);
const detailResponse = await owner.call(`admin/customers/${fixtureAccountId}`);
assert.equal(detailResponse.status, 200);
const detailText = await detailResponse.text();
const detail = JSON.parse(detailText) as {
  customer: { id: string; state: string };
  sites: unknown[];
  limits: { resource: string; source: string }[];
};
assert.equal(detail.customer.id, fixtureAccountId);
assert.equal(detail.customer.state, "suspended");
assert.equal(detail.sites.length, 1);
const [detailSite] = detail.sites as Record<string, unknown>[];
assert.deepEqual(Object.keys(detailSite ?? {}).sort(), [
  "hostname",
  "id",
  "liveVersion",
  "name",
  "state",
  "storageCapBytes",
  "suspended",
  "trafficLimitBytes",
  "trafficLimitSource",
  "trafficMonth",
  "trafficTopUpBytes",
  "trafficUsedBytes",
]);
assert.equal(detail.limits.length, 8);
assert.ok(
  detail.limits.every(({ source }) =>
    ["default", "account", "site"].includes(source),
  ),
);
assert.doesNotMatch(detailText, /passwordHash|token|draft|preview/i);
assert.equal((await owner.call(`admin/customers/${randomUUID()}`)).status, 404);
const firstTopUp = await owner.call("admin/traffic-top-ups", topUpBody);
assert.equal(firstTopUp.status, 200);
const firstGrant = (await firstTopUp.json()) as {
  status: string;
  month: string;
  totalTopUpBytes: string;
};
assert.equal(firstGrant.status, "applied");
const repeatedTopUp = await owner.call("admin/traffic-top-ups", topUpBody);
assert.equal(repeatedTopUp.status, 200);
assert.deepEqual(await repeatedTopUp.json(), {
  ...firstGrant,
  status: "replayed",
});
const concurrentBody = { ...topUpBody, requestId: randomUUID(), bytes: 500 };
const concurrent = await Promise.all([
  owner.call("admin/traffic-top-ups", concurrentBody),
  owner.call("admin/traffic-top-ups", concurrentBody),
]);
assert.deepEqual(
  concurrent.map(({ status }) => status),
  [200, 200],
);
const concurrentResults = (await Promise.all(
  concurrent.map((response) => response.json()),
)) as { status: string; totalTopUpBytes: string }[];
assert.deepEqual(concurrentResults.map(({ status }) => status).sort(), [
  "applied",
  "replayed",
]);
assert.deepEqual(
  new Set(concurrentResults.map(({ totalTopUpBytes }) => totalTopUpBytes)),
  new Set([String(BigInt(firstGrant.totalTopUpBytes) + 500n)]),
);
const siteTopUp = {
  requestId: randomUUID(),
  target: {
    scope: "site",
    accountId: fixtureAccountId,
    siteId: detailSite?.["id"],
  },
  bytes: 250,
  reason: "Verify the site top-up",
};
const siteGrant = await owner.call("admin/traffic-top-ups", siteTopUp);
assert.equal(siteGrant.status, 200);
assert.deepEqual(await siteGrant.json(), {
  status: "applied",
  month: firstGrant.month,
  totalTopUpBytes: "250",
});
assert.equal(
  (
    await owner.call("admin/traffic-top-ups", {
      ...siteTopUp,
      requestId: randomUUID(),
      target: { ...siteTopUp.target, accountId: randomUUID() },
    })
  ).status,
  404,
);
const topUpDetail = (await (
  await owner.call(`admin/customers/${fixtureAccountId}`)
).json()) as { sites: { trafficTopUpBytes: string }[] };
assert.equal(topUpDetail.sites[0]?.trafficTopUpBytes, "250");
assert.equal(
  (await owner.call("admin/traffic-top-ups", { ...topUpBody, bytes: 1001 }))
    .status,
  409,
);
assert.equal(
  (
    await owner.call("admin/traffic-top-ups", {
      ...topUpBody,
      requestId: randomUUID(),
      target: { scope: "account", accountId: randomUUID() },
    })
  ).status,
  404,
);
assert.equal(
  (await owner.call("admin/traffic-top-ups", { ...topUpBody, bytes: 0 }))
    .status,
  400,
);
const topUpAuditResponse = await owner.call(
  "admin/audit?action=traffic.top-up&limit=100",
);
assert.equal(topUpAuditResponse.status, 200);
const topUpAudit = (await topUpAuditResponse.json()) as {
  entries: { id: string; occurredAt: string; action: string }[];
};
const topUpEntries = topUpAudit.entries.filter(
  ({ id }) => id === topUpRequestId,
);
assert.equal(topUpEntries.length, 1);
assert.deepEqual(topUpEntries[0], {
  id: topUpRequestId,
  occurredAt: topUpEntries[0]?.occurredAt,
  actor: email,
  action: `traffic.top-up.account:${fixtureAccountId}:${firstGrant.month}:1000`,
  target: { scope: "account", accountId: fixtureAccountId, siteId: null },
  outcome: "succeeded",
  reason: topUpBody.reason,
  previous: null,
  next: firstGrant.totalTopUpBytes,
});
assert.ok(
  topUpAudit.entries.every(({ action }) =>
    action.startsWith("traffic.top-up."),
  ),
);
const times = topUpAudit.entries.map(({ occurredAt }) => occurredAt);
assert.deepEqual(times, [...times].sort().reverse());
const auditWalk: string[] = [];
for (let cursor = ""; auditWalk.length < 400;) {
  const response = await owner.call(
    `admin/audit?limit=2${cursor && `&cursor=${cursor}`}`,
  );
  assert.equal(response.status, 200);
  const page = (await response.json()) as {
    entries: { id: string }[];
    nextCursor: string | null;
  };
  assert.ok(page.entries.length <= 2);
  auditWalk.push(...page.entries.map(({ id }) => id));
  if (!page.nextCursor) break;
  cursor = page.nextCursor;
}
assert.equal(new Set(auditWalk).size, auditWalk.length);
assert.ok(auditWalk.includes(topUpRequestId));
assert.equal((await owner.call("admin/audit?limit=0")).status, 400);
console.log(
  "PASS: administrator directory, audit read and idempotent traffic top-up enforce Super Admin access on real PostgreSQL.",
);
let noticeFound = false;
for (let attempt = 0; attempt < 20 && !noticeFound; attempt++) {
  const response: Response = await fetch(
    `${origin}/development/mail/api/v1/search?query=${encodeURIComponent(`to:${fixtureEmail}`)}`,
    {
      signal: AbortSignal.timeout(5000),
    },
  );
  assert.equal(response.status, 200);
  const inbox = (await response.json()) as { messages: { Subject: string }[] };
  noticeFound = inbox.messages.some(
    ({ Subject }) => Subject === "Codomain askıya alma bildirimi",
  );
  if (!noticeFound) await new Promise((resolve) => setTimeout(resolve, 250));
}
assert.ok(
  noticeFound,
  "The Worker should deliver the localized suspension notice.",
);
let alerts = 0;
for (let attempt = 0; attempt < 40 && alerts === 0; attempt++) {
  const response: Response = await fetch(
    `${origin}/development/mail/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    { signal: AbortSignal.timeout(5000) },
  );
  assert.equal(response.status, 200);
  const inbox = (await response.json()) as { messages: { Subject: string }[] };
  alerts = inbox.messages.filter(
    ({ Subject }) => Subject === "Codomain critical job alert",
  ).length;
  if (alerts === 0) await new Promise((resolve) => setTimeout(resolve, 500));
}
assert.equal(
  alerts,
  1,
  "The Worker should email an operator about uncertain critical jobs.",
);
assert.equal(
  (await owner.call("admin/suspensions", { ...restricted, action: "lift" }))
    .status,
  200,
);
const command = { ...restricted, kind: "account-deletion", action: "schedule" };
const begin = await owner.call("admin/actions/begin", { command, password });
assert.equal(begin.status, 200);
const { challengeId } = await begin.json();
const actionCode = await codeFromMail(
  email,
  "Codomain administrative action confirmation code",
);
const proof = { command, challengeId, code: actionCode };
assert.equal(
  (
    await owner.call("admin/actions/confirm", {
      ...proof,
      command: { ...command, accountId: randomUUID() },
    })
  ).status,
  401,
);
assert.equal((await owner.call("admin/actions/confirm", proof)).status, 200);
assert.equal((await owner.call("admin/actions/confirm", proof)).status, 401);
console.log(
  "Administrator operating controls: independent maintenance, authenticated health, localized suspension mail and one-use deletion proof passed.",
);
assert.equal((await browser().call("admin/mail/submissions")).status, 401);
const submissionHistory = await owner.call("admin/mail/submissions");
assert.equal(submissionHistory.status, 200);
assert.equal(submissionHistory.headers.get("Cache-Control"), "no-store");
const submissionRows = (await submissionHistory.json()) as {
  recipient: string;
  template: string;
  status: string;
  messageId: string;
}[];
for (const [recipient, template] of [
  [email, "smtp-test"],
  [email, "admin-sign-in-code"],
  [email, "admin-action-code"],
  [email, "operator-alert"],
  [fixtureEmail, "account-suspension"],
]) {
  assert.ok(
    submissionRows.some(
      (row) =>
        row.recipient === recipient &&
        row.template === template &&
        row.status === "sent" &&
        row.messageId.startsWith("<"),
    ),
    template,
  );
}
assert.ok(
  submissionRows.every(
    (row) =>
      ![
        "subject",
        "text",
        "body",
        "code",
        "password",
        "secret",
        "accountId",
      ].some((key) => Object.hasOwn(row, key)),
  ),
);
console.log(
  "PASS: administrator-only SMTP submission history records metadata for multiple mail types without message contents.",
);
assert.equal((await owner.call("admin/logout", {})).status, 200);
assert.equal((await owner.call("admin/session")).status, 401);

ctl(["stop", "smtp"]);
try {
  assert.throws(() =>
    ctl(
      [...cli, "apps/worker/dist/admin-smtp-repair.js", email],
      JSON.stringify(smtp),
    ),
  );
  const unavailable = await owner.call("admin/login", { email, password });
  assert.equal(unavailable.status, 200);
  assert.deepEqual(await unavailable.json(), { status: "mail-unavailable" });
  const [recoveryCode] = recoveryCodes;
  assert.ok(recoveryCode);
  const emergency = await Promise.all([
    setup.call("admin/login", { email, password, recoveryCode }),
    other.call("admin/login", { email, password, recoveryCode }),
  ]);
  assert.deepEqual(emergency.map(({ status }) => status).sort(), [200, 401]);
  assert.equal(
    (await owner.call("admin/login", { email, password, recoveryCode })).status,
    401,
  );
} finally {
  ctl(["up", "-d", "--wait", "--wait-timeout", "45", "smtp"]);
}
assert.equal(
  ctl(
    [...cli, "apps/worker/dist/admin-smtp-repair.js", email],
    JSON.stringify(smtp),
  ),
  "SMTP settings updated.",
);
const audit = JSON.parse(
  ctl([
    ...cli,
    "--input-type=module",
    "-e",
    `import { createWorkerDatabase } from "./apps/worker/dist/database.js";
const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const records = await database.getRepository("AdminAudit").find({
    where: { action: "smtp.restore-local" },
    select: { actor: true, outcome: true }
  });
  console.log(JSON.stringify(records));
} finally {
  await database.destroy();
}`,
  ]),
) as { actor: string; outcome: string }[];
assert.deepEqual(
  audit.map(({ actor, outcome }) => `${actor}:${outcome}`).sort(),
  ["host-cli:failed", "host-cli:succeeded"],
);
console.log(
  "Administrator setup, SMTP test, email OTP, restrictive grants, concurrent one-use recovery and CLI SMTP repair passed.",
);
