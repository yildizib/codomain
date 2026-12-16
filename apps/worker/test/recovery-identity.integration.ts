import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { reconcileRestoredIdentity } from "@codomain/identity/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against disposable integration services.");
}

const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const accountId = randomUUID();
  const administratorId = randomUUID();
  const codes = database.getRepository("AdminRecoveryCode");
  const accounts = database.getRepository("PasswordAccount");
  const now = new Date();
  const digest = "a".repeat(64);
  const unconsumed = "b".repeat(64);
  await database.getRepository("AdminAccount").insert({
    id: administratorId,
    email: `${administratorId}@example.test`,
    passwordHash: "fixture",
    language: "en",
    verifiedAt: now,
  });
  await codes.insert([
    { adminId: administratorId, digest },
    { adminId: administratorId, digest: unconsumed },
  ]);
  await accounts.insert({
    id: accountId,
    email: `${accountId}@example.test`,
    passwordHash: "old-fixture",
    language: "en",
    termsVersion: "fixture",
    privacyVersion: "fixture",
    acceptedAt: now,
    verifiedAt: now,
    sessionVersion: 1,
    loginOtpEnabled: false,
  });
  const mcp = database.getRepository("McpCredential");
  const tokenId = randomUUID();
  await mcp.insert({
    id: tokenId,
    accountId,
    name: "Restored credential",
    digest: "c".repeat(64),
    state: "active",
    createdAt: now,
  });
  const links = database.getRepository("AccountLink");
  const deliveries = database.getRepository("AccountLinkDelivery");
  await links.insert({
    accountId,
    purpose: "reset-password",
    digest,
    expiresAt: new Date(now.getTime() + 600_000),
  });
  await deliveries.insert({
    id: randomUUID(),
    accountId,
    purpose: "reset-password",
    digest,
    sealedToken: "fixture",
    createdAt: now,
  });
  const codeId = "8115f21d-71ca-8115-8cdd-ac1bdf223417";
  const changes = [
    {
      name: `mcp-security-${randomUUID()}.json`,
      data: { kind: "mcp-token", tokenId, sequence: "1", state: "revoked" },
    },
    {
      name: `customer-session-revocation-${randomUUID()}.json`,
      data: {
        kind: "customer-session-revocation",
        accountId,
        siteId: null,
        sessionVersion: 3,
        passwordRenewalRequired: false,
      },
    },
    {
      name: `administrator-recovery-code-use-${codeId}.json`,
      data: {
        kind: "administrator-recovery-code-use",
        administratorId,
        codeId,
      },
    },
    {
      name: `customer-session-revocation-${randomUUID()}.json`,
      data: {
        kind: "customer-session-revocation",
        accountId,
        siteId: null,
        sessionVersion: 2,
        passwordRenewalRequired: true,
      },
    },
  ];

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await database.transaction((manager) =>
      reconcileRestoredIdentity(manager, changes),
    );
    const account = await accounts.findOneByOrFail({ id: accountId });
    assert.equal(account.sessionVersion, 3);
    assert.equal(account.passwordRenewalRequired, true);
    assert.equal(
      await codes.existsBy({ adminId: administratorId, digest }),
      false,
    );
    assert.equal(
      await codes.existsBy({ adminId: administratorId, digest: unconsumed }),
      true,
    );
    assert.equal(await links.existsBy({ accountId }), false);
    assert.equal(await deliveries.existsBy({ accountId }), false);
    assert.equal((await mcp.findOneByOrFail({ id: tokenId })).state, "revoked");
  }

  console.log(
    "PASS: verified recovery changes consume only the recorded administrator code and keep restored passwords superseded across retries.",
  );
} finally {
  await database.destroy();
}
