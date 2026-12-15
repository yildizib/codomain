import { IsNull, type EntityManager } from "typeorm";
import { publishingSites } from "./publishing-site.js";
import {
  readPublishingSite,
  revokePreview,
  siteVersions,
  type SiteVersionRow,
} from "./site-version.js";

type PublicationPorts<Replacement> = {
  verify(version: SiteVersionRow): Promise<boolean>;
  setOnline(online: boolean): Promise<void>;
  replaceDraft?: (version: SiteVersionRow) => Promise<Replacement>;
};
export async function clearLiveSelection(
  manager: EntityManager,
  siteId: string,
) {
  await manager
    .getRepository(publishingSites)
    .update({ siteId }, { liveVersionId: null });
}

// The caller holds the owned site's write lock and commits these effects together.
export async function changePublication<Replacement extends { status: string }>(
  manager: EntityManager,
  siteId: string,
  command: { kind: "publish"; versionId: string } | { kind: "unpublish" },
  ports: PublicationPorts<Replacement>,
) {
  const version =
    command.kind === "publish"
      ? await manager.getRepository(siteVersions).findOneBy({
          siteId,
          id: command.versionId,
          trashExpiresAt: IsNull(),
        })
      : undefined;
  if (command.kind === "publish") {
    if (!version) return { status: "not-found" } as const;
    if (!(await ports.verify(version)))
      return { status: "unavailable" } as const;
  }
  const replacement =
    version && ports.replaceDraft
      ? await ports.replaceDraft(version)
      : undefined;
  if (replacement && replacement.status !== "reset") return replacement;
  // Save-before-replace can allocate a new sequence number inside this transaction.
  const state = await readPublishingSite(manager, siteId);
  await manager
    .getRepository(publishingSites)
    .upsert({ ...state, liveVersionId: version?.id ?? null }, ["siteId"]);
  await ports.setOnline(Boolean(version));
  if (!version) return { status: "unpublished" } as const;
  await revokePreview(manager, siteId, version.id);
  return {
    status: "published" as const,
    versionId: version.id,
    ...(replacement && { replacement }),
  };
}
