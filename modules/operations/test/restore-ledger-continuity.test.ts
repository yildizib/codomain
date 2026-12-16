import type { EntityManager } from "typeorm";
import { expect, it, vi } from "vitest";
import { verifyRestoredLedgerContinuity } from "../src/infrastructure/restore-ledger-continuity";

it("requires independent copies for each unprotected change present in the restored database", async () => {
  const pending: Record<string, object> = {
    SiteDeletionLedger: { siteId: "site-id" },
    VersionDeletionLedger: { versionId: "version-id" },
    OwnerDeletionLedger: { id: "owner-event" },
    McpSecurityLedger: { id: "token-event" },
    SuspensionLedger: { id: "event", kind: "customer-session-revocation" },
  };
  const getRepository = vi.fn(({ options }: { options: { name: string } }) => ({
    find: vi.fn().mockResolvedValue([pending[options.name]]),
  }));
  const manager = { getRepository } as unknown as EntityManager;
  const complete = [
    { name: "site-site-id.json" },
    { name: "version-version-id.json" },
    { name: "owner-deletion-owner-event.json" },
    { name: "mcp-security-token-event.json" },
    { name: "customer-session-revocation-event.json" },
  ];

  await expect(
    verifyRestoredLedgerContinuity(manager, complete),
  ).resolves.toBeUndefined();
  for (const missing of complete) {
    await expect(
      verifyRestoredLedgerContinuity(
        manager,
        complete.filter((record) => record !== missing),
      ),
    ).rejects.toThrow("has no independent recovery record");
  }
});
