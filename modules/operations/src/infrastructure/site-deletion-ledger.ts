import { randomUUID } from "node:crypto";
import { link, open, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { EntitySchema, IsNull, type EntityManager } from "typeorm";

interface SiteDeletion {
  siteId: string;
  requestedAt: Date;
}

interface SiteDeletionRow extends SiteDeletion {
  protectedAt: Date | null;
}

export const siteDeletionLedger = new EntitySchema<SiteDeletionRow>({
  name: "SiteDeletionLedger",
  tableName: "operations_site_deletion",
  columns: {
    siteId: { name: "site_id", type: "uuid", primary: true },
    requestedAt: { name: "requested_at", type: "timestamptz" },
    protectedAt: { name: "protected_at", type: "timestamptz", nullable: true },
  },
});

export async function recordPendingSiteDeletion(
  manager: EntityManager,
  entry: SiteDeletion,
) {
  await manager.getRepository(siteDeletionLedger).insert(entry);
}

export function hasSiteDeletion(manager: EntityManager, siteId: string) {
  return manager.getRepository(siteDeletionLedger).existsBy({ siteId });
}

export function listPendingSiteDeletions(manager: EntityManager) {
  return manager.getRepository(siteDeletionLedger).find({
    where: { protectedAt: IsNull() },
    order: { requestedAt: "ASC", siteId: "ASC" },
    take: 20,
  });
}

export async function markSiteDeletionProtected(
  manager: EntityManager,
  siteId: string,
  { requirePending = true } = {},
) {
  const result = await manager
    .getRepository(siteDeletionLedger)
    .update({ siteId, protectedAt: IsNull() }, { protectedAt: new Date() });
  if (requirePending && result.affected !== 1)
    throw new Error("Pending site deletion record missing.");
}

function fileExists(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}

export async function protectSiteDeletion(
  directory: string,
  entry: SiteDeletion,
  write: typeof appendRecoveryFile = appendRecoveryFile,
) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      entry.siteId,
    )
  ) {
    throw new Error("Invalid deletion record site ID.");
  }
  await write(directory, `site-${entry.siteId}.json`, {
    kind: "site",
    id: entry.siteId,
    at: entry.requestedAt,
  });
}

export async function appendRecoveryFile(
  directory: string,
  filename: string,
  value: object,
) {
  const target = join(directory, filename);
  const contents = JSON.stringify(value);
  const temporary = join(directory, `.pending-${randomUUID()}`);
  const file = await open(temporary, "wx", 0o600);
  try {
    try {
      await file.writeFile(contents, "utf8");
      await file.sync();
    } finally {
      await file.close();
    }
    try {
      await link(temporary, target);
    } catch (error) {
      if (!fileExists(error)) throw error;
      if ((await readFile(target, "utf8")) !== contents)
        throw new Error(
          "Independent recovery record does not match the pending entry.",
        );
    }
  } finally {
    await unlink(temporary);
  }
  const parent = await open(directory, "r");
  try {
    await parent.sync();
  } finally {
    await parent.close();
  }
}
