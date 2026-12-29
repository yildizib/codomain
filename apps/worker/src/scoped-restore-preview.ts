import { createHash } from "node:crypto";
import type { ScopedRestoreTarget } from "@codomain/contracts/admin";
import {
  readExportSnapshotFiles,
  readSiteDraft,
} from "@codomain/content/composition";
import {
  readOwnerExportProfile,
  readScopedRestoreAccount,
} from "@codomain/identity/composition";
import {
  readExportVersions,
  readPublishingSite,
  readRetiredVersionFloor,
} from "@codomain/publishing/composition";
import {
  listOwnedSites,
  readScopedRestoreSite,
  readSiteAccountId,
} from "@codomain/sites/composition";

type Manager = Parameters<typeof listOwnedSites>[0];
type Site = Awaited<ReturnType<typeof listOwnedSites>>[number];

export function digestScopedRestoreEvidence(value: unknown) {
  return createHash("sha256")
    .update(
      JSON.stringify(value, (_key, entry: unknown) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry))
          return entry;
        return Object.fromEntries(
          Object.entries(entry).sort(([left], [right]) =>
            left < right ? -1 : 1,
          ),
        );
      }),
    )
    .digest("hex");
}

async function readSite(
  manager: Manager,
  target: ScopedRestoreTarget,
  site: Site,
) {
  const { id: siteId } = site;
  const files = (snapshotId: string) =>
    readExportSnapshotFiles(manager, {
      accountId: target.accountId,
      siteId,
      snapshotId,
    });
  const publishing = await readPublishingSite(manager, siteId);
  const allVersions = await readExportVersions(manager, siteId);
  const versionOnly = target.scope === "version";
  const versions = await Promise.all(
    allVersions
      .filter(({ id }) => !versionOnly || id === target.versionId)
      .map(async (version) => ({ ...version, files: await files(version.id) })),
  );
  const draft = versionOnly ? null : await readSiteDraft(manager, siteId);
  return {
    site,
    // Binds every setting the replacement overwrites, including unlisted ones.
    settings: versionOnly
      ? null
      : await readScopedRestoreSite(manager, target.accountId, siteId),
    publishing,
    versionNumbers: allVersions.map(({ id, number }) => ({ id, number })),
    draft: draft ? { ...draft, files: await files(draft.id) } : null,
    versions,
  };
}

async function readScope(
  manager: Manager,
  target: ScopedRestoreTarget,
  now: Date,
) {
  const profile = await readOwnerExportProfile(manager, target.accountId, now);
  let sites = await listOwnedSites(manager, target.accountId);
  if (target.scope !== "account") {
    const owner = await readSiteAccountId(manager, target.siteId);
    sites = sites.filter(({ id }) => id === target.siteId);
    if (owner && (owner !== target.accountId || sites.length !== 1)) {
      throw new Error("The selected site does not have verified ownership.");
    }
  }
  if (!profile && sites.length) {
    throw new Error("The selected site has no eligible account.");
  }
  return {
    profile: target.scope === "account" ? (profile ?? null) : null,
    // Binds every setting the replacement reads, including unlisted ones.
    account:
      target.scope === "account"
        ? await readScopedRestoreAccount(manager, target.accountId)
        : null,
    sites: await Promise.all(
      sites.map((site) => readSite(manager, target, site)),
    ),
  };
}

function summarizeFiles(
  current: Awaited<ReturnType<typeof readExportSnapshotFiles>>,
  archived: Awaited<ReturnType<typeof readExportSnapshotFiles>>,
) {
  const before = new Map(current.map((file) => [file.path, file]));
  const after = new Map(archived.map((file) => [file.path, file]));
  return {
    added: archived
      .filter(({ path }) => !before.has(path))
      .map(({ path }) => path),
    removed: current
      .filter(({ path }) => !after.has(path))
      .map(({ path }) => path),
    replaced: archived
      .filter(({ path, sha256, size }) => {
        const existing = before.get(path);
        return (
          existing && (existing.sha256 !== sha256 || existing.size !== size)
        );
      })
      .map(({ path }) => path),
  };
}

export async function previewScopedRestore(
  current: Manager,
  archived: Manager,
  target: ScopedRestoreTarget,
  evidence: { point: string; manifestSha256: string; ledgerSha256: string },
  now: Date,
) {
  const [before, after] = await Promise.all([
    readScope(current, target, now),
    readScope(archived, target, now),
  ]);
  const selectedSite = after.sites[0];
  const present =
    target.scope === "account"
      ? after.profile
      : target.scope === "site"
        ? selectedSite
        : selectedSite?.versions[0];
  if (!present)
    throw new Error("The selected scope is unavailable in the verified point.");

  const currentSites = new Map(
    before.sites.map((site) => [site.site.id, site]),
  );
  const archivedSites = new Map(
    after.sites.map((site) => [site.site.id, site]),
  );
  const retiredFloors = new Map<string, number>();
  for (const siteId of archivedSites.keys()) {
    if (currentSites.has(siteId)) continue;
    if (
      target.scope === "version" ||
      (await readSiteAccountId(current, siteId))
    ) {
      throw new Error("The archived site has no compatible current ownership.");
    }
    // An earlier account restore may have removed this site.
    retiredFloors.set(siteId, await readRetiredVersionFloor(current, siteId));
  }
  const sites = Array.from(
    new Set([...currentSites.keys(), ...archivedSites.keys()]),
  )
    .sort()
    .map((siteId) => {
      const existing = currentSites.get(siteId);
      const restored = archivedSites.get(siteId);
      const currentVersions = new Map(
        existing?.versions.map((version) => [version.id, version]),
      );
      const archivedVersions = new Map(
        restored?.versions.map((version) => [version.id, version]),
      );
      const versions = Array.from(
        new Set([...currentVersions.keys(), ...archivedVersions.keys()]),
      )
        .sort()
        .map((id) => {
          const oldVersion = currentVersions.get(id);
          const newVersion = archivedVersions.get(id);
          return {
            id,
            currentNumber: oldVersion?.number ?? null,
            archivedNumber: newVersion?.number ?? null,
            files: summarizeFiles(
              oldVersion?.files ?? [],
              newVersion?.files ?? [],
            ),
          };
        });
      return {
        siteId,
        currentHostname: existing?.site.label ?? null,
        archivedHostname: restored?.site.label ?? null,
        currentSiteState: existing?.site.state ?? null,
        archivedSiteState: restored?.site.state ?? null,
        currentLiveVersionId: existing?.publishing.liveVersionId ?? null,
        archivedLiveVersionId: restored?.publishing.liveVersionId ?? null,
        minimumVersionFloor: Math.max(
          existing?.publishing.lastVersionNumber ?? 0,
          restored?.publishing.lastVersionNumber ?? 0,
          retiredFloors.get(siteId) ?? 0,
        ),
        draftFiles:
          target.scope === "version"
            ? null
            : summarizeFiles(
                existing?.draft?.files ?? [],
                restored?.draft?.files ?? [],
              ),
        versions,
      };
    });
  return {
    target,
    point: evidence.point,
    backupManifestSha256: evidence.manifestSha256,
    previewSha256: digestScopedRestoreEvidence({
      target,
      evidence,
      before,
      after,
      sites,
    }),
    currentAccountPresent:
      target.scope === "account" ? before.profile !== null : null,
    sites,
  };
}
