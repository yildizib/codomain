import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { reconcileRestoredIdentity } from "@codomain/identity/composition";
import {
  recordPendingSiteDeletion,
  verifyRestoredLedgerContinuity,
} from "@codomain/operations/composition";
import { createWorkerDatabase } from "../src/database.ts";
import { reconcileRestoredRestrictions } from "../src/restore-restrictions.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against disposable integration services.");
}

const database = createWorkerDatabase(process.env);
await database.initialize();
try {
  const fixtureVerified = new Error(
    "Roll back the disposable recovery fixtures.",
  );
  await assert.rejects(
    database.transaction(async (manager) => {
      const accountId = randomUUID();
      const administratorId = randomUUID();
      const removedSiteId = randomUUID();
      const siteId = randomUUID();
      const codes = manager.getRepository("AdminRecoveryCode");
      const accounts = manager.getRepository("PasswordAccount");
      const now = new Date();
      await recordPendingSiteDeletion(manager, {
        siteId: removedSiteId,
        requestedAt: now,
      });
      await assert.rejects(
        verifyRestoredLedgerContinuity(manager, []),
        /no independent recovery record/,
      );
      const digest = "a".repeat(64);
      const unconsumed = "b".repeat(64);
      await manager.getRepository("AdminAccount").insert({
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
      const mcp = manager.getRepository("McpCredential");
      const sites = manager.getRepository("Site");
      await sites.insert({
        id: siteId,
        accountId,
        name: "Recovery fixture",
        nameKey: siteId,
        createdAt: now,
        state: "offline",
      });
      const dueAt = new Date(now.getTime() + 7 * 86_400_000);
      const tokenId = randomUUID();
      await mcp.insert({
        id: tokenId,
        accountId,
        name: "Restored credential",
        digest: "c".repeat(64),
        state: "active",
        createdAt: now,
      });
      const links = manager.getRepository("AccountLink");
      const deliveries = manager.getRepository("AccountLinkDelivery");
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
          name: `suspension-${randomUUID()}.json`,
          data: {
            kind: "suspension",
            sequence: "1",
            accountId,
            siteId,
            suspendedAt: now.toISOString(),
            endsAt: null,
          },
        },
        {
          name: `administrator-site-deletion-${randomUUID()}.json`,
          data: {
            kind: "administrator-site-deletion",
            sequence: "2",
            accountId,
            siteId,
            dueAt: dueAt.toISOString(),
          },
        },
        {
          name: `site-${removedSiteId}.json`,
          data: { kind: "site", id: removedSiteId, at: now.toISOString() },
        },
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
        await manager.transaction(async (transaction) => {
          await verifyRestoredLedgerContinuity(transaction, changes);
          await reconcileRestoredIdentity(transaction, changes);
          await reconcileRestoredRestrictions(transaction, changes);
        });
        const account = await accounts.findOneByOrFail({ id: accountId });
        assert.equal(account.sessionVersion, 3);
        assert.equal(account.passwordRenewalRequired, true);
        assert.equal(
          await codes.existsBy({ adminId: administratorId, digest }),
          false,
        );
        assert.equal(
          await codes.existsBy({
            adminId: administratorId,
            digest: unconsumed,
          }),
          true,
        );
        assert.equal(await links.existsBy({ accountId }), false);
        assert.equal(await deliveries.existsBy({ accountId }), false);
        assert.equal(
          (await mcp.findOneByOrFail({ id: tokenId })).state,
          "revoked",
        );
        const site = await sites.findOneByOrFail({ id: siteId });
        assert.deepEqual(site.suspendedAt, now);
        assert.deepEqual(site.administratorDeletionDueAt, dueAt);
        assert.equal(site.suspensionCleanupPending, true);
      }
      throw fixtureVerified;
    }),
    (error) => error === fixtureVerified,
  );

  console.log(
    "PASS: verified recovery preserves token and password revocation, individual recovery-code consumption, suspension and deletion deadlines across retries.",
  );
} finally {
  await database.destroy();
}
