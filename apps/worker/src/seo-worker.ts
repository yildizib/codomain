import { versionSettingsSchema } from "@codomain/contracts/mcp-sites";
import {
  PrivateUploadFiles,
  readStaticSnapshot,
} from "@codomain/content/composition";
import {
  analyzeSeoSnapshot,
  claimSeoReport,
  finishSeoReport,
  readSeoVersion,
} from "@codomain/publishing/composition";
import { readActiveSiteAddress } from "@codomain/sites/composition";
import type { createWorkerDatabase } from "./database.js";

export function createSeoWorker(
  database: ReturnType<typeof createWorkerDatabase>,
  files: Pick<PrivateUploadFiles, "readVerified">,
  suffix: string,
) {
  const manager = database.manager;
  return async () => {
    const claim = await claimSeoReport(manager, new Date());
    if (!claim) return;
    let report;
    try {
      const version = await readSeoVersion(manager, claim.versionId);
      const site =
        version && (await readActiveSiteAddress(manager, version.siteId));
      if (version && site) {
        const signal = AbortSignal.timeout(120_000);
        report = await analyzeSeoSnapshot({
          origin: new URL(`http://${site.label}.${suffix}`),
          settings: versionSettingsSchema.parse(version.settings),
          ...(await readStaticSnapshot(
            manager,
            {
              accountId: site.accountId,
              siteId: version.siteId,
              snapshotId: version.id,
            },
            files,
            signal,
          )),
        });
      }
    } catch (error) {
      await finishSeoReport(manager, claim, undefined, new Date());
      throw new Error(
        "Static SEO analysis could not read the verified snapshot.",
        { cause: error },
      );
    }
    await finishSeoReport(manager, claim, report, new Date());
  };
}
