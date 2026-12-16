import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createEmptySiteDraft,
  PrivateUploadFiles,
  removeUnreferencedRestoredFiles,
  verifyRestoredContent,
} from "@codomain/content/composition";
import { reconcileRestoredIdentity } from "@codomain/identity/composition";
import {
  holdRestoredOperations,
  recordCriticalIntent,
  recordPendingSiteDeletion,
  verifyRestoredLedgerContinuity,
} from "@codomain/operations/composition";
import { holdRestoredMail } from "@codomain/communications/composition";
import {
  rescheduleRestoredSeoReports,
  scheduleSeoReport,
} from "@codomain/publishing/composition";
import { createWorkerDatabase } from "../src/database.ts";
import { reconcileRestoredRestrictions } from "../src/restore-restrictions.ts";
import { reconcileRestoredSiteDeletions } from "../src/restore-site-deletions.ts";
import { reconcileRestoredVersionDeletions } from "../src/restore-version-deletions.ts";
import { lockSiteCapacity } from "@codomain/usage/composition";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against disposable integration services.");
}
const { reconcileRestoredOwnerDeletions } = (await import(
  new URL("../dist/restore-owner-deletions.js", import.meta.url).href
)) as typeof import("../src/restore-owner-deletions.ts");

const database = createWorkerDatabase(process.env);
await database.initialize();
const storage = await mkdtemp(join(tmpdir(), "codomain-recovery-fixture-"));
try {
  const fixtureVerified = new Error(
    "Roll back the disposable recovery fixtures.",
  );
  await assert.rejects(
    database.transaction(async (manager) => {
      const accountId = randomUUID();
      const folder = join(storage, "verified", accountId);
      await mkdir(folder, { recursive: true });
      const body = "retained";
      const sha256 = createHash("sha256").update(body).digest("hex");
      await writeFile(join(folder, sha256), body);
      await writeFile(join(folder, "a".repeat(64)), "obsolete");
      const administratorId = randomUUID();
      const permanentAccountId = randomUUID();
      const cancelledAccountId = randomUUID();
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
      await accounts.insert(
        [permanentAccountId, cancelledAccountId].map((id) => ({
          id,
          email: `${id}@example.test`,
          language: "en",
          termsVersion: "fixture",
          privacyVersion: "fixture",
          acceptedAt: now,
          verifiedAt: now,
          sessionVersion: 1,
        })),
      );
      const mcp = manager.getRepository("McpCredential");
      const sites = manager.getRepository("Site");
      const permanentSite = randomUUID();
      const cancelledSite = randomUUID();
      await sites.insert(
        [
          { id: permanentSite, accountId: permanentAccountId },
          { id: cancelledSite, accountId: cancelledAccountId },
        ].map((site) => ({
          ...site,
          name: "Account deletion fixture",
          nameKey: site.id,
          createdAt: now,
          state: "online",
        })),
      );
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
      const scheduledAt = new Date(now.getTime() - 8 * 86_400_000);
      const permanentDueAt = new Date(now.getTime() - 86_400_000);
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
        sha256,
        size: body.length,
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
          {
            accountId: permanentAccountId,
            state: "scheduled",
            sequence: "1",
            at: scheduledAt.toISOString(),
            dueAt: permanentDueAt.toISOString(),
          },
          {
            accountId: permanentAccountId,
            state: "permanent",
            sequence: "2",
            at: now.toISOString(),
            dueAt: permanentDueAt.toISOString(),
          },
          {
            accountId: cancelledAccountId,
            state: "cancelled",
            sequence: "3",
            at: now.toISOString(),
            dueAt: null,
            administrator: true,
          },
        ].map((change) => ({
          name: `owner-deletion-${randomUUID()}.json`,
          data: { kind: "owner-deletion", ...change },
        })),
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
            at: now.toISOString(),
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
            at: now.toISOString(),
            dueAt: dueAt.toISOString(),
          },
        },
        {
          name: `site-${removedSiteId}.json`,
          data: { kind: "site", id: removedSiteId, at: now.toISOString() },
        },
        {
          name: `mcp-security-${randomUUID()}.json`,
          data: {
            kind: "mcp-token",
            tokenId,
            sequence: "1",
            state: "revoked",
            at: now.toISOString(),
          },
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
          await reconcileRestoredOwnerDeletions(transaction, changes);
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
        assert.equal(
          await accounts.existsBy({ id: permanentAccountId }),
          false,
        );
        assert.equal(await sites.existsBy({ id: permanentSite }), false);
        assert.equal(
          (await sites.findOneByOrFail({ id: cancelledSite })).state,
          "offline",
        );
        const restoredOwner = await accounts.findOneByOrFail({
          id: cancelledAccountId,
        });
        assert.equal(restoredOwner.deletionDueAt, null);
        assert.equal(restoredOwner.administratorDeletion, false);
      }
      const files = new PrivateUploadFiles(storage);
      const retained = await verifyRestoredContent(
        manager,
        files,
        async (snapshot) => {
          assert.equal(snapshot.siteId, siteId);
          assert.equal(snapshot.snapshotId, retainedVersionId);
        },
      );
      await removeUnreferencedRestoredFiles(files, retained);
      assert.deepEqual(await files.verifiedHashes(accountId), [sha256]);
      const operationId = randomUUID();
      await recordCriticalIntent(manager, operationId, now);
      await scheduleSeoReport(manager, retainedVersionId, now);
      const reports = manager.getRepository("SeoReport");
      await reports.update(
        { versionId: retainedVersionId },
        {
          status: "running",
          claimId: randomUUID(),
          attempts: 2,
        },
      );
      await holdRestoredOperations(manager, now);
      await holdRestoredMail(manager, now);
      await rescheduleRestoredSeoReports(manager, now);
      assert.equal(
        (
          await manager
            .getRepository("CriticalOperation")
            .findOneByOrFail({ id: operationId })
        ).status,
        "uncertain",
      );
      assert.equal(
        await manager
          .getRepository("CriticalDispatch")
          .existsBy({ operationId }),
        false,
      );
      const report = await reports.findOneByOrFail({
        versionId: retainedVersionId,
      });
      assert.equal(report.status, "pending");
      assert.equal(report.attempts, 0);
      assert.equal(report.claimId, null);
      throw fixtureVerified;
    }),
    (error) => error === fixtureVerified,
  );

  console.log(
    "PASS: verified recovery preserves identity restrictions, site and version deletion, shared files, site capacity and version numbers across retries.",
  );
} finally {
  await database.destroy();
  await rm(storage, { recursive: true, force: true });
}
