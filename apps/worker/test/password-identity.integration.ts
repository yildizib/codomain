import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import {
  PasswordIdentity,
  type PasswordIdentitySecurity,
} from "@codomain/identity";
import {
  createAccountLinkCipher,
  passwordIdentitySecurity,
  PostgresPasswordAccounts,
  RedisAccountLinkLimiter,
  verifyPassword,
} from "@codomain/identity/composition";
import {
  criticalOperation,
  recordCriticalIntent,
} from "@codomain/operations/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against disposable integration services.");
}

const database = createWorkerDatabase(process.env);
const redis = new Redis({ host: "redis", maxRetriesPerRequest: 1 });
const cipher = createAccountLinkCipher(randomBytes(32));
const limit = { attempts: 3, windowSeconds: 3600 };
const limiter = new RedisAccountLinkLimiter(
  redis,
  {
    register: { ip: limit },
    "verify-email": { ip: limit, email: limit },
    "reset-password": { ip: limit, email: limit },
  },
  randomBytes(32),
);
const store = new PostgresPasswordAccounts(
  database,
  cipher.seal,
  recordCriticalIntent,
);
const issued: string[] = [];
const security: PasswordIdentitySecurity = {
  ...passwordIdentitySecurity,
  newLinkToken() {
    const token = passwordIdentitySecurity.newLinkToken();
    issued.push(token.secret);
    return token;
  },
};
const policies = { terms: "fixture-terms", privacy: "fixture-privacy" };
const email = `${randomUUID()}@example.test`;
const input = {
  email,
  password: "Fixture123",
  language: "en",
  policies,
} as const;
let clock = new Date();
const identity = new PasswordIdentity(
  store,
  security,
  limiter,
  policies,
  () => clock,
);

try {
  await database.initialize();
  assert.equal(await database.showMigrations(), false);
  const operationsBefore = await database
    .getRepository(criticalOperation)
    .count();

  const rollback = new PostgresPasswordAccounts(
    database,
    cipher.seal,
    async (manager, id, now) => {
      await recordCriticalIntent(manager, id, now);
      throw new Error("identity rollback fixture");
    },
  );
  const rollbackAddress = `${randomUUID()}@example.test`;
  const aborting = new PasswordIdentity(
    rollback,
    security,
    limiter,
    policies,
    () => clock,
  );
  await assert.rejects(
    aborting.register({ ...input, email: rollbackAddress }, "192.0.2.10"),
    /identity rollback fixture/,
  );
  assert.equal(await store.findByEmail(rollbackAddress), null);
  assert.equal(
    await database.getRepository(criticalOperation).count(),
    operationsBefore,
  );

  const contenders = await Promise.all([
    identity.register(input, "192.0.2.1"),
    identity.register(input, "192.0.2.2"),
  ]);
  assert.deepEqual(contenders.map(({ status }) => status).sort(), [
    "invalid-email",
    "registered",
  ]);
  const row = await store.findByEmail(email);
  assert.ok(row);
  assert.equal(row.verifiedAt, null);
  assert.equal(row.termsVersion, policies.terms);
  assert.equal(row.privacyVersion, policies.privacy);
  assert.ok(await verifyPassword(input.password, row.passwordHash));
  const deliveries = database.getRepository<{
    id: string;
    accountId: string;
    digest: string;
    sealedToken: string;
  }>("AccountLinkDelivery");
  const first = await deliveries.findOneByOrFail({ accountId: row.id });
  const firstSecret = cipher.open(first.sealedToken, first.digest);
  assert.ok(issued.includes(firstSecret));
  assert.equal(
    await database.getRepository(criticalOperation).existsBy({ id: first.id }),
    true,
  );
  assert.notEqual(firstSecret, first.sealedToken);

  assert.deepEqual(
    await identity.requestLink("verify-email", email, "192.0.2.1"),
    { status: "accepted" },
  );
  const replaced = issued.at(-1);
  assert.ok(replaced && replaced !== firstSecret);
  assert.equal(await identity.verifyEmail(firstSecret), false);
  clock = new Date(clock.getTime() + 15 * 60_000);
  assert.equal(await identity.verifyEmail(replaced), false);
  await identity.requestLink("verify-email", email, "192.0.2.1");
  const fresh = issued.at(-1);
  assert.ok(fresh && fresh !== replaced);
  const verified = await Promise.all([
    identity.verifyEmail(fresh),
    identity.verifyEmail(fresh),
  ]);
  assert.deepEqual(verified.sort(), [false, true]);
  assert.ok((await store.findByEmail(email))?.verifiedAt);

  await identity.requestLink("reset-password", email, "192.0.2.1");
  const reset = issued.at(-1);
  assert.ok(reset);
  assert.equal(
    (await identity.resetPassword(reset, "Fixture456")).status,
    "reset",
  );
  assert.equal(
    (await identity.resetPassword(reset, "Fixture789")).status,
    "invalid-link",
  );
  const changed = await store.findByEmail(email);
  assert.ok(changed);
  assert.equal(changed.sessionVersion, 1);
  assert.ok(await verifyPassword("Fixture456", changed.passwordHash));
  assert.equal(
    await verifyPassword(input.password, changed.passwordHash),
    false,
  );

  const attempts = await Promise.all(
    Array.from({ length: 5 }, (_, index) =>
      identity.requestLink(
        "reset-password",
        "unknown@example.test",
        `192.0.2.${index + 20}`,
      ),
    ),
  );
  assert.equal(
    attempts.filter(({ status }) => status === "accepted").length,
    3,
  );
  assert.equal(
    attempts.filter(({ status }) => status === "rate-limited").length,
    2,
  );
  assert.equal(
    await database.getRepository(criticalOperation).count(),
    operationsBefore + 4,
  );
  console.log(
    "PASS: identity rollback, duplicate race, protected delivery intent, link replacement/expiry, reset, and atomic rate limits",
  );
} finally {
  if (database.isInitialized) await database.destroy();
  redis.disconnect();
}
