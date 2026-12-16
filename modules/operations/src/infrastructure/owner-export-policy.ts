import { EntitySchema, In, type EntityManager } from "typeorm";

const defaultScope = "default";
const defaultCooldownHours = 24;

interface OwnerExportPolicyRow {
  scope: string;
  accountId: string | null;
  cooldownHours: number | null;
  accountRestricted: boolean;
  restrictedSiteIds: string[];
}

export const ownerExportPolicies = new EntitySchema<OwnerExportPolicyRow>({
  name: "OwnerExportPolicy",
  tableName: "operations_owner_export_policy",
  columns: {
    scope: { type: "varchar", length: 36, primary: true },
    accountId: { name: "account_id", type: "uuid", nullable: true },
    cooldownHours: { name: "cooldown_hours", type: "integer", nullable: true },
    accountRestricted: {
      name: "account_restricted",
      type: "boolean",
      default: false,
    },
    restrictedSiteIds: {
      name: "restricted_site_ids",
      type: "uuid",
      array: true,
      default: "{}",
    },
  },
});

export async function readOwnerExportPolicy(
  manager: EntityManager,
  accountId: string,
) {
  const rows = await manager.getRepository(ownerExportPolicies).findBy({
    scope: In([defaultScope, accountId]),
  });
  const owner = rows.find(({ scope }) => scope === accountId);
  return {
    cooldownHours:
      owner?.cooldownHours ??
      rows.find(({ scope }) => scope === defaultScope)?.cooldownHours ??
      defaultCooldownHours,
    accountRestricted: owner?.accountRestricted ?? false,
    restrictedSiteIds: owner?.restrictedSiteIds ?? [],
  };
}

export async function saveOwnerExportCooldown(
  manager: EntityManager,
  accountId: string | null,
  cooldownHours: number | null,
) {
  if (
    cooldownHours !== null &&
    (!Number.isSafeInteger(cooldownHours) ||
      cooldownHours < 1 ||
      cooldownHours > 2_147_483_647)
  )
    throw new RangeError("Invalid owner export cooldown.");
  await manager
    .getRepository(ownerExportPolicies)
    .upsert({ scope: accountId ?? defaultScope, accountId, cooldownHours }, [
      "scope",
    ]);
}

export async function writeOwnerExportRestriction(
  transaction: EntityManager,
  accountId: string,
  siteId: string | null,
  restricted: boolean,
) {
  const repository = transaction.getRepository(ownerExportPolicies);
  const scope = accountId;
  const policy = await repository.findOneBy({ scope });
  if (siteId === null) {
    if ((policy?.accountRestricted ?? false) === restricted) return false;
    await repository.upsert(
      { scope, accountId, accountRestricted: restricted },
      ["scope"],
    );
  } else {
    const sites = new Set(policy?.restrictedSiteIds);
    if (sites.has(siteId) === restricted) return false;
    if (restricted) sites.add(siteId);
    else sites.delete(siteId);
    await repository.upsert(
      { scope, accountId, restrictedSiteIds: [...sites].sort() },
      ["scope"],
    );
  }
  return true;
}
