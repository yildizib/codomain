import { EntitySchema, In, type EntityManager } from "typeorm";

const platform = "default";
export const mcpAdmissionDefaults = {
  accountRequests: 600,
  tokenRequests: 300,
  siteCreations: 10,
  activeOperations: 10,
};
export type McpAdmissionLimit = keyof typeof mcpAdmissionDefaults;
export interface McpAdmissionPolicyRow {
  scope: string;
  resource: McpAdmissionLimit;
  value: number;
}
export const mcpAdmissionPolicies = new EntitySchema<McpAdmissionPolicyRow>({
  name: "McpAdmissionPolicy",
  tableName: "usage_mcp_admission_policy",
  columns: {
    scope: { type: "varchar", length: 36, primary: true },
    resource: { type: "varchar", length: 32, primary: true },
    value: { type: "integer" },
  },
});

export async function readMcpAdmissionLimits(
  manager: EntityManager,
  accountId: string,
) {
  const rows = await manager
    .getRepository(mcpAdmissionPolicies)
    .findBy({ scope: In([platform, accountId]) });
  const effective = (resource: McpAdmissionLimit) =>
    rows.find((row) => row.scope === accountId && row.resource === resource)
      ?.value ??
    rows.find((row) => row.scope === platform && row.resource === resource)
      ?.value ??
    mcpAdmissionDefaults[resource];
  return {
    accountRequests: effective("accountRequests"),
    tokenRequests: effective("tokenRequests"),
    siteCreations: effective("siteCreations"),
    activeOperations: effective("activeOperations"),
  };
}

export async function saveMcpAdmissionLimit(
  manager: EntityManager,
  accountId: string | null,
  resource: McpAdmissionLimit,
  value: number | null,
) {
  const scope = accountId ?? platform;
  const policies = manager.getRepository(mcpAdmissionPolicies);
  if (value === null) await policies.delete({ scope, resource });
  else await policies.upsert({ scope, resource, value }, ["scope", "resource"]);
}

export async function deleteOwnerMcpAdmissionPolicy(
  manager: EntityManager,
  accountId: string,
) {
  await manager
    .getRepository(mcpAdmissionPolicies)
    .delete({ scope: accountId });
}
