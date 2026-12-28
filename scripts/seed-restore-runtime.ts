import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createWorkerDatabase } from "../apps/worker/src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against disposable verification services.");
}
const database = createWorkerDatabase(process.env);
await database.initialize();
const content = "Restored customer content";
const sha256 = createHash("sha256").update(content).digest("hex");
const accountId = randomUUID();
const siteId = randomUUID();
const versionId = randomUUID();
const blobId = randomUUID();
const draftId = randomUUID();
const now = new Date();
try {
  if (process.argv[2] === "advance-floor") {
    const updated = await database
      .getRepository("PublishingSite")
      .update({ lastVersionNumber: 1 }, { lastVersionNumber: 7 });
    if (updated.affected !== 1)
      throw new Error("Missing fixture version floor.");
    const renamed = await database
      .getRepository("FileReference")
      .update({ path: "index.html" }, { path: "current-only.html" });
    if (renamed.affected !== 1)
      throw new Error("Missing fixture file reference.");
  } else if (process.argv[2] === "lose-live-page") {
    const administrators = database.getRepository("AdminAccount");
    await administrators.remove(await administrators.find());
    const [site] = await database.getRepository("PublishingSite").find();
    const lost = await database
      .getRepository("FileReference")
      .update(
        { snapshotId: site?.liveVersionId, path: "index.html" },
        { path: "current-only.html" },
      );
    if (lost.affected !== 1) throw new Error("Missing restored live page.");
  } else if (process.argv[2] === "check-floor") {
    const sites = await database.getRepository("PublishingSite").find();
    if (sites.length !== 1 || sites[0]?.lastVersionNumber !== 7) {
      throw new Error(
        "The restored target did not preserve the source version floor.",
      );
    }
  } else {
    const folder = join("/var/lib/codomain/uploads/verified", accountId);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, sha256), content);
    await database.transaction(async (manager) => {
      await manager.getRepository("PasswordAccount").insert({
        id: accountId,
        email: `${accountId}@example.test`,
        language: "en",
        termsVersion: "fixture",
        privacyVersion: "fixture",
        acceptedAt: now,
        verifiedAt: now,
        sessionVersion: 0,
      });
      await manager.getRepository("Site").insert({
        id: siteId,
        accountId,
        name: "Restored",
        nameKey: "restored",
        state: "online",
        createdAt: now,
      });
      await manager
        .getRepository("HostnameClaim")
        .insert({ label: "restored", siteId });
      await manager.getRepository("SiteVersion").insert({
        id: versionId,
        siteId,
        number: 1,
        description: "Restore verification",
        fingerprint: sha256,
        settings: {},
        createdAt: now,
        previewToken: "a".repeat(48),
        previewGeneration: 0,
        previewRevoked: false,
      });
      await manager.getRepository("PublishingSite").insert({
        siteId,
        lastVersionNumber: 1,
        versionLimit: 5,
        appliedVersionLimit: 5,
        liveVersionId: versionId,
      });
      await manager.getRepository("VerifiedBlob").insert({
        id: blobId,
        accountId,
        sha256,
        size: Buffer.byteLength(content),
      });
      await manager.getRepository("FileReference").insert({
        snapshotId: versionId,
        siteId,
        accountId,
        blobId,
        path: "index.html",
      });
      await manager.getRepository("SiteDraft").insert({
        id: draftId,
        siteId,
        revision: 1,
        createdAt: now,
        settings: {},
      });
      await manager.getRepository("FileReference").insert({
        snapshotId: draftId,
        siteId,
        accountId,
        blobId,
        path: "draft.html",
      });
    });
    console.log(JSON.stringify({ accountId, siteId, versionId }));
  }
} finally {
  await database.destroy();
}
