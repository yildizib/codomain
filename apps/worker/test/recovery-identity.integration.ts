import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createEmptySiteDraft } from "@codomain/content/composition";
import { reconcileRestoredIdentity } from "@codomain/identity/composition";
import {
  recordPendingSiteDeletion,
  verifyRestoredLedgerContinuity,
} from "@codomain/operations/composition";
import { createWorkerDatabase } from "../src/database.ts";
import { reconcileRestoredRestrictions } from "../src/restore-restrictions.ts";
import { reconcileRestoredSiteDeletions } from "../src/restore-site-deletions.ts";
import { reconcileRestoredVersionDeletions } from "../src/restore-version-deletions.ts";
import { lockSiteCapacity } from "@codomain/usage/composition";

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
        state: "online",
      });
      await sites.insert({
        id: removedSiteId,
        accountId,
        name: "Permanently deleted fixture",
        nameKey: removedSiteId,
        createdAt: now,
        state: "offline",
      });
      const capacity = await lockSiteCapacity(manager, accountId);
      await capacity.allocate();
      await capacity.allocate();
      const removedDraft = await createEmptySiteDraft(
        manager,
        removedSiteId,
        now,
      );
      const dueAt = new Date(now.getTime() + 7 * 86_400_000);
      const versionId = randomUUID();
      const retainedVersionId = randomUUID();
      const versionTemplate = {
        siteId,
        description: "Recovery fixture",
        fingerprint: "d".repeat(64),
        settings: {},
        createdAt: now,
        previewGeneration: 0,
        previewRevoked: false,
      };
      const versions = manager.getRepository("SiteVersion");
      await versions.insert([
        {
          ...versionTemplate,
          id: versionId,
          number: 4,
          previewToken: "a".repeat(48),
        },
        {
          ...versionTemplate,
          id: retainedVersionId,
          number: 3,
          previewToken: "b".repeat(48),
        },
      ]);
      const publishing = manager.getRepository("PublishingSite");
      await publishing.insert({
        siteId,
        lastVersionNumber: 4,
        versionLimit: 5,
        appliedVersionLimit: 5,
        liveVersionId: versionId,
      });
      const blobId = randomUUID();
      await manager.getRepository("VerifiedBlob").insert({
        id: blobId,
        accountId,
        sha256: "f".repeat(64),
        size: 8,
      });
      const references = manager.getRepository("FileReference");
      await references.insert(
        [versionId, retainedVersionId].map((snapshotId) => ({
          siteId,
          accountId,
          snapshotId,
          blobId,
          path: "index.html",
        })),
      );
      await references.insert({
        siteId: removedSiteId,
        accountId,
        snapshotId: removedDraft,
        blobId,
        path: "index.html",
      });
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
        ...[
          { versionId, versionNumber: 4 },
          { versionId: randomUUID(), versionNumber: 9 },
        ].map((version) => ({
          name: `version-${version.versionId}.json`,
          data: { kind: "version", accountId, siteId, ...version },
        })),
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
          await reconcileRestoredSiteDeletions(transaction, changes);
          await reconcileRestoredVersionDeletions(transaction, changes);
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
        assert.equal(site.state, "offline");
        assert.equal(await sites.existsBy({ id: removedSiteId }), false);
        assert.equal(
          await references.existsBy({ siteId: removedSiteId }),
          false,
        );
        assert.equal((await lockSiteCapacity(manager, accountId)).inUse, 1);
        assert.equal(await versions.existsBy({ id: versionId }), false);
        assert.equal(
          await references.existsBy({ snapshotId: versionId }),
          false,
        );
        assert.equal(
          await references.existsBy({ snapshotId: retainedVersionId }),
          true,
        );
        const publication = await publishing.findOneByOrFail({ siteId });
        assert.equal(publication.lastVersionNumber, 9);
        assert.equal(publication.liveVersionId, null);
      }
      throw fixtureVerified;
    }),
    (error) => error === fixtureVerified,
  );

  console.log(
    "PASS: verified recovery preserves identity restrictions, site and version deletion, shared files, site capacity and version numbers across retries.",
  );
} finally {
  await database.destroy();
}
