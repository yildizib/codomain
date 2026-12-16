import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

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
    async call(path: string, body?: object) {
      const response = await fetch(`${origin}/api/v1/${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          Origin: origin!,
          Cookie: Array.from(jar, ([name, value]) => `${name}=${value}`).join(
            "; ",
          ),
          ...(body ? { "Content-Type": "application/json" } : {}),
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
async function codeFromMail(recipient = email) {
  const search = await fetch(
    `${origin}/development/mail/api/v1/search?query=${encodeURIComponent(`to:${recipient}`)}`,
    { signal: AbortSignal.timeout(5000) },
  );
  assert.equal(search.status, 200);
  const { messages } = (await search.json()) as {
    messages: { ID: string; Subject: string }[];
  };
  const message = messages.find(
    ({ ID, Subject }) =>
      !seen.has(ID) && Subject === "Codomain administrator verification code",
  );
  assert.ok(message);
  seen.add(message.ID);
  const response = await fetch(
    `${origin}/development/mail/api/v1/message/${encodeURIComponent(message.ID)}`,
    { signal: AbortSignal.timeout(5000) },
  );
  const { Text } = (await response.json()) as { Text: string };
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
