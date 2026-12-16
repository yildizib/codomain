import { randomUUID } from "node:crypto";
import {
  ArrayContains,
  EntitySchema,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThan,
  Not,
  type EntityManager,
} from "typeorm";
import { recordCriticalIntent } from "./critical-jobs.js";
import {
  readOwnerExportPolicy,
  writeOwnerExportRestriction,
} from "./owner-export-policy.js";

const dayMs = 24 * 60 * 60 * 1000;

interface OwnerExportRow {
  id: string;
  accountId: string;
  requestedAt: Date;
  preparedAt: Date | null;
  expiresAt: Date | null;
  archiveId: string | null;
  readyMailId: string | null;
  includedSiteIds: string[] | null;
  status: "queued" | "ready" | "failed" | "expired";
}

export const ownerExports = new EntitySchema<OwnerExportRow>({
  name: "OwnerExport",
  tableName: "operations_owner_export",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    requestedAt: { name: "requested_at", type: "timestamptz" },
    preparedAt: { name: "prepared_at", type: "timestamptz", nullable: true },
    expiresAt: { name: "expires_at", type: "timestamptz", nullable: true },
    archiveId: { name: "archive_id", type: "uuid", nullable: true },
    readyMailId: {
      name: "ready_mail_id",
      type: "uuid",
      unique: true,
      nullable: true,
    },
    status: { type: "varchar" },
    includedSiteIds: {
      name: "included_site_ids",
      type: "uuid",
      array: true,
      nullable: true,
    },
  },
  indices: [
    {
      name: "ix_operations_owner_export_account",
      columns: ["accountId", "requestedAt"],
    },
    {
      name: "ix_operations_owner_export_status",
      columns: ["status", "requestedAt"],
    },
  ],
});

// The OTP confirmation already serializes requests on the owner row.
export async function requestOwnerExport(
  transaction: EntityManager,
  accountId: string,
  requestedAt: Date,
) {
  const exports = transaction.getRepository(ownerExports);
  const policy = await readOwnerExportPolicy(transaction, accountId);
  if (policy.accountRestricted) return { status: "restricted" } as const;
  const cooldown = policy.cooldownHours * 3_600_000;
  const previous = await exports.findOne({
    where: {
      accountId,
      requestedAt: MoreThan(new Date(requestedAt.getTime() - cooldown)),
    },
    order: { requestedAt: "DESC", id: "DESC" },
  });
  if (previous) {
    return {
      status: "cooldown",
      retryAt: new Date(previous.requestedAt.getTime() + cooldown),
    } as const;
  }
  const id = randomUUID();
  await exports.insert({ id, accountId, requestedAt, status: "queued" });
  return { status: "queued", id, requestedAt } as const;
}

export function listQueuedOwnerExports(manager: EntityManager) {
  return manager.getRepository(ownerExports).find({
    where: { status: "queued", archiveId: IsNull() },
    select: { id: true, accountId: true },
    order: { requestedAt: "ASC", id: "ASC" },
    take: 20,
  });
}

export function readQueuedOwnerExport(manager: EntityManager, id: string) {
  return manager
    .getRepository(ownerExports)
    .findOneBy({ id, status: "queued", archiveId: IsNull() });
}

export function hasOwnerExportArchive(
  manager: EntityManager,
  accountId: string,
  archiveId: string,
) {
  return manager.getRepository(ownerExports).existsBy({ accountId, archiveId });
}

function downloadDeadline(expiresAt: Date, deletionDueAt: Date | null) {
  return deletionDueAt && deletionDueAt < expiresAt ? deletionDueAt : expiresAt;
}

export async function prepareOwnerExport(
  transaction: EntityManager,
  input: {
    id: string;
    accountId: string;
    archiveId: string;
    includedSiteIds: string[];
    originalDeadline: Date | null;
  },
  preparedAt: Date,
  deletionDueAt: Date | null,
) {
  const expiresAt = downloadDeadline(
    input.originalDeadline ?? new Date(preparedAt.getTime() + dayMs),
    deletionDueAt,
  );
  if (expiresAt <= preparedAt) return false;
  const { id, accountId, archiveId } = input;
  const readyMailId = randomUUID();
  const result = await transaction.getRepository(ownerExports).update(
    { id, accountId, status: "queued", archiveId: IsNull() },
    {
      archiveId,
      readyMailId,
      status: "ready",
      preparedAt,
      expiresAt,
      includedSiteIds: input.includedSiteIds,
    },
  );
  if (result.affected !== 1) return false;
  await recordCriticalIntent(transaction, readyMailId, preparedAt);
  return true;
}

export function readOwnerExportMail(
  manager: EntityManager,
  readyMailId: string,
  now: Date,
) {
  return manager.getRepository(ownerExports).findOne({
    where: { readyMailId, status: "ready", expiresAt: MoreThan(now) },
    select: { accountId: true },
  });
}

export async function failOwnerExport(manager: EntityManager, id: string) {
  await manager
    .getRepository(ownerExports)
    .update({ id, status: "queued" }, { status: "failed" });
}

export async function listOwnerExports(
  manager: EntityManager,
  accountId: string,
  deletionDueAt: Date | null,
  now: Date,
) {
  const rows = await manager.getRepository(ownerExports).find({
    where: { accountId },
    order: { requestedAt: "DESC", id: "DESC" },
    take: 20,
  });
  return rows.map(({ id, status, requestedAt, expiresAt }) => {
    const deadline = expiresAt && downloadDeadline(expiresAt, deletionDueAt);
    return {
      id,
      status: deadline && deadline <= now ? ("expired" as const) : status,
      requestedAt: requestedAt.toISOString(),
      expiresAt: deadline?.toISOString() ?? null,
    };
  });
}

export async function readOwnerExportDownload(
  manager: EntityManager,
  accountId: string,
  id: string,
  deletionDueAt: Date | null,
  now: Date,
) {
  const archive = await manager.getRepository(ownerExports).findOneBy({
    id,
    accountId,
    status: "ready",
    expiresAt: MoreThan(now),
  });
  if (!archive?.archiveId || !archive.expiresAt) return undefined;
  const expiresAt = downloadDeadline(archive.expiresAt, deletionDueAt);
  return expiresAt > now
    ? { archiveId: archive.archiveId, expiresAt }
    : undefined;
}

export async function expireOwnerExports(
  manager: EntityManager,
  now: Date,
  discard: (entry: { accountId: string; archiveId: string }) => Promise<void>,
) {
  const repository = manager.getRepository(ownerExports);
  const due = {
    status: In<OwnerExportRow["status"]>(["ready", "queued"]),
    expiresAt: LessThanOrEqual(now),
  };
  await repository.update(due, { status: "expired", readyMailId: null });
  const stale = {
    status: In<OwnerExportRow["status"]>(["queued", "expired", "failed"]),
    archiveId: Not(IsNull()),
  };
  for (const { id, accountId, archiveId } of await repository.find({
    where: stale,
    order: { expiresAt: "ASC", id: "ASC" },
    take: 20,
  })) {
    if (!archiveId) continue;
    await discard({ accountId, archiveId });
    await repository.update({ ...stale, id, archiveId }, { archiveId: null });
  }
}

// The caller holds the identity owner's write lock for this transaction.
export async function changeOwnerExportRestriction(
  transaction: EntityManager,
  accountId: string,
  siteId: string | null,
  restricted: boolean,
) {
  const changed = await writeOwnerExportRestriction(
    transaction,
    accountId,
    siteId,
    restricted,
  );
  if (!changed || !restricted) return changed;
  const repository = transaction.getRepository(ownerExports);
  if (siteId === null) {
    await repository.update(
      { accountId, status: In(["queued", "ready"]) },
      { status: "expired", readyMailId: null },
    );
  } else {
    await repository.update(
      [
        {
          accountId,
          status: "ready",
          includedSiteIds: ArrayContains([siteId]),
        },
        { accountId, status: "ready", includedSiteIds: IsNull() },
      ],
      { status: "queued", readyMailId: null },
    );
  }
  return true;
}
