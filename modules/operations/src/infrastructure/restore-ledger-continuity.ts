import { IsNull, type EntityManager } from "typeorm";
import { mcpSecurityLedger } from "./mcp-security-ledger.js";
import { ownerDeletionLedger } from "./owner-deletion-ledger.js";
import { siteDeletionLedger } from "./site-deletion-ledger.js";
import { suspensionLedger } from "./suspension-ledger.js";
import { versionDeletionLedger } from "./version-deletion-ledger.js";

export async function verifyRestoredLedgerContinuity(
  manager: EntityManager,
  independent: readonly { name: string }[],
) {
  const names = new Set(independent.map(({ name }) => name));
  const pending = { protectedAt: IsNull() };
  const sites = await manager.getRepository(siteDeletionLedger).find({
    select: { siteId: true },
    where: pending,
  });
  const versions = await manager.getRepository(versionDeletionLedger).find({
    select: { versionId: true },
    where: pending,
  });
  const owners = await manager.getRepository(ownerDeletionLedger).find({
    select: { id: true },
    where: pending,
  });
  const tokens = await manager.getRepository(mcpSecurityLedger).find({
    select: { id: true },
    where: pending,
  });
  const restrictions = await manager.getRepository(suspensionLedger).find({
    select: { id: true, kind: true },
    where: pending,
  });
  const required = [
    ...sites.map(({ siteId }) => `site-${siteId}.json`),
    ...versions.map(({ versionId }) => `version-${versionId}.json`),
    ...owners.map(({ id }) => `owner-deletion-${id}.json`),
    ...tokens.map(({ id }) => `mcp-security-${id}.json`),
    ...restrictions.map(({ id, kind }) => `${kind}-${id}.json`),
  ];
  if (required.some((name) => !names.has(name))) {
    throw new Error(
      "A pending change in the restored database has no independent recovery record.",
    );
  }
}
