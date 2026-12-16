import { EntitySchema, In, type EntityManager } from "typeorm";

const platform = "default";

export const panelSessionLimits = new EntitySchema<{
  scope: string;
  limit: number;
}>({
  name: "PanelSessionLimit",
  tableName: "identity_panel_session_limit",
  columns: {
    scope: { type: "varchar", length: 36, primary: true },
    limit: { type: "integer" },
  },
});

export async function readPanelSessionLimit(
  manager: EntityManager,
  accountId: string,
  configuredDefault: number,
) {
  const values = await manager.getRepository(panelSessionLimits).findBy({
    scope: In([accountId, platform]),
  });
  return (
    values.find(({ scope }) => scope === accountId)?.limit ??
    values.find(({ scope }) => scope === platform)?.limit ??
    configuredDefault
  );
}

export async function savePanelSessionLimit(
  manager: EntityManager,
  accountId: string | null,
  value: number | null,
) {
  const scope = accountId ?? platform;
  const repository = manager.getRepository(panelSessionLimits);
  if (value === null) await repository.delete({ scope });
  else await repository.upsert({ scope, limit: value }, ["scope"]);
}
