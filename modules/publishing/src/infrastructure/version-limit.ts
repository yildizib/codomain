import { EntitySchema, In, type EntityManager } from "typeorm";

const platform = "default";
export const versionLimits = new EntitySchema<{ scope: string; value: number }>(
  {
    name: "VersionLimit",
    tableName: "publishing_version_limit",
    columns: {
      scope: { type: "varchar", length: 36, primary: true },
      value: { type: "integer" },
    },
  },
);

export async function resolveVersionLimit(
  manager: EntityManager,
  accountId: string,
): Promise<{ value: number | undefined; source: "account" | "default" }> {
  const settings = await manager
    .getRepository(versionLimits)
    .findBy({ scope: In([accountId, platform]) });
  const account = settings.find((row) => row.scope === accountId)?.value;
  return account !== undefined
    ? { value: account, source: "account" }
    : {
        value: settings.find((row) => row.scope === platform)?.value,
        source: "default",
      };
}

export async function readVersionLimit(
  manager: EntityManager,
  accountId: string,
) {
  return (await resolveVersionLimit(manager, accountId)).value;
}

export async function saveVersionLimit(
  manager: EntityManager,
  accountId: string | null,
  value: number | null,
) {
  const scope = accountId ?? platform;
  const settings = manager.getRepository(versionLimits);
  if (value === null) await settings.delete({ scope });
  else await settings.upsert({ scope, value }, ["scope"]);
}
