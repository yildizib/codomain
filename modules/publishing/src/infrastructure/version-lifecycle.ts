import { In, IsNull, LessThanOrEqual, type EntityManager } from "typeorm";
import { publishingSites } from "./publishing-site.js";
import {
  readPublishingSite,
  siteVersions,
  trashVersion,
} from "./site-version.js";

export function listSiteVersions(manager: EntityManager, siteId: string) {
  return manager.getRepository(siteVersions).find({
    where: { siteId },
    order: { number: "DESC" },
  });
}

export async function changeVersionLifecycle(
  manager: EntityManager,
  siteId: string,
  command:
    | { action: "trash" | "restore"; versionId: string }
    | { action: "purge"; versionIds: string[]; expiredOnly?: boolean },
  now: Date,
  onPurge: (
    versionIds: string[],
    versions: readonly { id: string; number: number }[],
  ) => Promise<void>,
  configuredLimit?: number,
) {
  const versions = manager.getRepository(siteVersions);
  const ids =
    command.action === "purge" ? command.versionIds : [command.versionId];
  const selected = await versions.findBy({ siteId, id: In(ids) });
  if (!ids.length || selected.length !== ids.length)
    return { status: "not-found" } as const;
  const state = await readPublishingSite(manager, siteId);
  if (ids.some((id) => id === state.liveVersionId))
    return { status: "live-version" } as const;

  if (command.action === "purge") {
    if (
      selected.some(
        ({ trashExpiresAt }) =>
          !trashExpiresAt || (command.expiredOnly && trashExpiresAt > now),
      )
    )
      return { status: "not-in-trash" } as const;
    await manager.getRepository(publishingSites).upsert(state, ["siteId"]);
    await onPurge(
      ids,
      selected.map(({ id, number }) => ({ id, number })),
    );
    await versions.delete({ siteId, id: In(ids) });
    return { status: "purged" } as const;
  }

  const version = selected[0];
  if (!version) return { status: "not-found" } as const;
  if (command.action === "trash") {
    await trashVersion(manager, siteId, version.id, now);
    return { status: "trashed" } as const;
  }
  if (!version.trashExpiresAt || version.trashExpiresAt <= now)
    return { status: "not-in-trash" } as const;
  if (
    (await versions.countBy({ siteId, trashExpiresAt: IsNull() })) >=
    (configuredLimit ?? state.versionLimit)
  )
    return { status: "version-limit" } as const;
  await versions.update(
    { siteId, id: version.id },
    { trashExpiresAt: null, previewRevoked: true },
  );
  return { status: "restored" } as const;
}

export function listExpiredVersions(manager: EntityManager, now: Date) {
  return manager.getRepository(siteVersions).find({
    where: { trashExpiresAt: LessThanOrEqual(now) },
    select: { id: true, siteId: true },
    order: { trashExpiresAt: "ASC", id: "ASC" },
    take: 50,
  });
}
