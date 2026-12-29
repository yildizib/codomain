import { EntitySchema, In, type EntityManager } from "typeorm";
import { uploadDefaults } from "../domain/upload-manifest.js";

const platform = "default";
export type UploadLimit =
  | "fileBytes"
  | "batchBytes"
  | "batchFiles"
  | "processingSeconds"
  | "draftLeaseSeconds"
  | "redirects";
export interface UploadPolicyRow {
  scope: string;
  resource: UploadLimit;
  value: number;
}
export const uploadPolicy = new EntitySchema<UploadPolicyRow>({
  name: "UploadPolicy",
  tableName: "content_upload_policy",
  columns: {
    scope: { type: "varchar", length: 36, primary: true },
    resource: { type: "varchar", length: 32, primary: true },
    value: { type: "integer" },
  },
});

export async function resolveUploadPolicy(
  manager: EntityManager,
  accountId: string,
) {
  const rows = await manager
    .getRepository(uploadPolicy)
    .findBy({ scope: In([platform, accountId]) });
  const effective = (
    resource: Exclude<UploadLimit, "draftLeaseSeconds" | "redirects">,
  ): { value: number; source: "account" | "default" } => {
    const account = rows.find(
      (row) => row.scope === accountId && row.resource === resource,
    )?.value;
    if (account !== undefined) return { value: account, source: "account" };
    return {
      value:
        rows.find((row) => row.scope === platform && row.resource === resource)
          ?.value ?? uploadDefaults[resource],
      source: "default",
    };
  };
  return {
    fileBytes: effective("fileBytes"),
    batchBytes: effective("batchBytes"),
    batchFiles: effective("batchFiles"),
    processingSeconds: effective("processingSeconds"),
  };
}

export async function readUploadPolicy(
  manager: EntityManager,
  accountId: string,
) {
  const policy = await resolveUploadPolicy(manager, accountId);
  return {
    fileBytes: policy.fileBytes.value,
    batchBytes: policy.batchBytes.value,
    batchFiles: policy.batchFiles.value,
    processingSeconds: policy.processingSeconds.value,
  };
}

export async function readContentLimit(
  manager: EntityManager,
  accountId: string,
  resource: "draftLeaseSeconds" | "redirects",
  fallback: number,
) {
  const rows = await manager.getRepository(uploadPolicy).findBy({
    scope: In([platform, accountId]),
    resource,
  });
  return (
    rows.find((row) => row.scope === accountId)?.value ??
    rows.find((row) => row.scope === platform)?.value ??
    fallback
  );
}

export async function saveUploadLimit(
  manager: EntityManager,
  accountId: string | null,
  resource: UploadLimit,
  value: number | null,
) {
  const scope = accountId ?? platform;
  const store = manager.getRepository(uploadPolicy);
  if (value === null) await store.delete({ scope, resource });
  else await store.upsert({ scope, resource, value }, ["scope", "resource"]);
}

export async function deleteOwnerUploadPolicy(
  manager: EntityManager,
  accountId: string,
) {
  await manager.getRepository(uploadPolicy).delete({ scope: accountId });
}
