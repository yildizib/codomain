import { IsNull, type EntityManager } from "typeorm";
import { revokeDraftLink } from "./draft-links.js";
import {
  captureSiteVersion,
  readPublishingSite,
  siteVersions,
} from "./site-version.js";

type ResetTarget =
  | { kind: "empty" | "latest" | "live" }
  | { kind: "version"; versionId: string };
type ResetDecision =
  { action: "discard" | "cancel" } | { action: "save"; description: string };
type DraftReference = { accountId: string; siteId: string; snapshotId: string };

interface ResetDraftPorts {
  versionLimit?: () => Promise<number | undefined>;
  validateSitemap?(
    manager: EntityManager,
    draft: DraftReference,
  ): Promise<boolean>;
  snapshot(
    manager: EntityManager,
    draft: DraftReference,
    settings: object,
  ): Promise<
    | { fingerprint: string; freeze(versionId: string): Promise<unknown> }
    | undefined
  >;
  reset(
    manager: EntityManager,
    draft: DraftReference,
    target: { id: string; settings: object } | undefined,
    now: Date,
  ): Promise<string>;
}

export async function resetDraftVersion(
  manager: EntityManager,
  draft: DraftReference & { revision: number; settings: object },
  command: { target: ResetTarget; decision?: ResetDecision | undefined },
  generation: number,
  now: Date,
  ports: ResetDraftPorts,
) {
  if (command.decision?.action === "cancel")
    return { status: "cancelled" } as const;
  const reference = {
    accountId: draft.accountId,
    siteId: draft.siteId,
    snapshotId: draft.snapshotId,
  };
  const versions = manager.getRepository(siteVersions);
  const { target } = command;
  const active = { siteId: draft.siteId, trashExpiresAt: IsNull() };
  let selected;
  if (target.kind === "latest") {
    selected = await versions.findOne({
      where: active,
      order: { number: "DESC" },
    });
  } else if (target.kind === "live") {
    const { liveVersionId } = await readPublishingSite(manager, draft.siteId);
    if (liveVersionId)
      selected = await versions.findOneBy({ ...active, id: liveVersionId });
  } else if (target.kind === "version") {
    selected = await versions.findOneBy({ ...active, id: target.versionId });
  }
  if (target.kind !== "empty" && !selected)
    return { status: "target-not-found" } as const;
  if (
    selected &&
    !(await ports.snapshot(
      manager,
      {
        accountId: draft.accountId,
        siteId: draft.siteId,
        snapshotId: selected.id,
      },
      selected.settings,
    ))
  )
    return { status: "target-not-found" } as const;
  if (draft.revision > 0 && !command.decision)
    return { status: "decision-required" } as const;
  if (command.decision?.action === "save") {
    const snapshot = await ports.snapshot(manager, reference, draft.settings);
    if (!snapshot) return { status: "missing-index" } as const;
    if (
      ports.validateSitemap &&
      !(await ports.validateSitemap(manager, reference))
    )
      return { status: "invalid-sitemap" } as const;
    const result = await captureSiteVersion(
      manager,
      {
        siteId: draft.siteId,
        description: command.decision.description,
        fingerprint: snapshot.fingerprint,
        settings: draft.settings,
        createdAt: now,
        previewGeneration: generation,
      },
      async (id) => {
        await snapshot.freeze(id);
      },
      selected?.id,
      await ports.versionLimit?.(),
    );
    if (!("version" in result)) return result;
  }
  const draftId = await ports.reset(
    manager,
    reference,
    selected ?? undefined,
    now,
  );
  await revokeDraftLink(manager, draft.siteId);
  return { status: "reset" as const, draftId };
}
