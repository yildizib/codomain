import { replaceScopedRestoreSites } from "@codomain/sites/composition";
import {
  applyScopedRestore,
  type ScopedRestoreInput,
} from "./apply-scoped-restore.js";
import {
  backupSiteState,
  changeSiteSlots,
  readArchivedSiteState,
  readScopedSiteState,
  replaceSiteState,
} from "./scoped-site-state.js";

function refuseTrash(site: { state: string } | null) {
  if (site && site.state !== "online" && site.state !== "offline")
    throw new Error("A site in trash cannot be replaced or restored.");
}

export async function applyScopedSite(input: ScopedRestoreInput) {
  const { command, evidence, currentFiles } = input;
  const { target } = command;
  if (
    target.scope !== "site" ||
    command.backupManifestSha256 !== evidence.manifestSha256
  ) {
    throw new Error(
      "This replacement requires the exact verified site scope and manifest.",
    );
  }
  const { accountId, siteId } = target;

  return applyScopedRestore(input, {
    async read(active, source) {
      const before = await readScopedSiteState(active, accountId, siteId);
      refuseTrash(before.site);
      const after = await readArchivedSiteState(
        active,
        source,
        accountId,
        siteId,
      );
      refuseTrash(after.site);
      return { before, after };
    },
    backup(before) {
      const { state, files } = backupSiteState(before);
      return { state: { target, ...state }, files };
    },
    files: ({ snapshots }) => snapshots.flatMap(({ files }) => files),
    async replace(active, { after: { site, ...state } }, context) {
      await changeSiteSlots(
        context.capacity,
        await replaceScopedRestoreSites(
          active,
          accountId,
          [site],
          [],
          context.now,
        ),
      );
      await replaceSiteState(
        active,
        { accountId, siteId },
        state,
        currentFiles,
        context,
      );
    },
  });
}
