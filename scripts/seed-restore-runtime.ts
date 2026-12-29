import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PrivateUploadFiles } from "../modules/content/dist/composition.js";
import { PostgresMcpCredentials } from "../modules/identity/dist/composition.js";
import { recordMcpSecurityChange } from "../modules/operations/dist/composition.js";
import { createWorkerDatabase } from "../apps/worker/src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable") {
  throw new Error("Run only against disposable verification services.");
}
const database = createWorkerDatabase(process.env);
await database.initialize();
const now = new Date();
// Disposable credential of the surviving account; revoked after the backup.
const mcpSecret = `cdm_${"A".repeat(43)}`;
async function seedAccount(label: string, content: string) {
  const sha256 = createHash("sha256").update(content).digest("hex");
  const accountId = randomUUID();
  const siteId = randomUUID();
  const versionId = randomUUID();
  const blobId = randomUUID();
  const draftId = randomUUID();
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
      name: label,
      nameKey: label.toLowerCase(),
      state: "online",
      createdAt: now,
    });
    await manager
      .getRepository("HostnameClaim")
      .insert({ label: label.toLowerCase(), siteId });
    await manager.getRepository("SiteVersion").insert({
      id: versionId,
      siteId,
      number: 1,
      description: "Restore verification",
      fingerprint: sha256,
      settings: {},
      createdAt: now,
      previewToken: label[0]!.toLowerCase().repeat(48),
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
  return { accountId, siteId, versionId };
}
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
  } else if (process.argv[2] === "delete-after-backup") {
    // The worker sweep writes the deletion and revocation to the independent
    // ledger and its witness, then purges the account and its files.
    const secondAccountId = (
      await database.getRepository("Site").findOneByOrFail({ name: "Second" })
    ).accountId;
    const credentials = new PostgresMcpCredentials(database.manager);
    if (!(await credentials.authenticate(mcpSecret)))
      throw new Error("The fixture credential is not active before revoking.");
    const credential = await database
      .getRepository("McpCredential")
      .findOneByOrFail({
        digest: createHash("sha256").update(mcpSecret).digest("hex"),
      });
    const revoked = await credentials.change(
      credential.accountId,
      { action: "revoke", id: credential.id },
      recordMcpSecurityChange,
    );
    if (revoked.status !== "changed")
      throw new Error("The fixture credential was not revoked.");
    // The seven-day grace period has passed; the sweep starts the deletion.
    await database
      .getRepository("PasswordAccount")
      .update(
        { id: secondAccountId },
        { deletionDueAt: new Date(now.getTime() - 1000) },
      );
    const { sweepRecoveryRecords } = (await import(
      new URL("../apps/worker/dist/site-deletion.js", import.meta.url).href
    )) as typeof import("../apps/worker/src/site-deletion.ts");
    const uploads = new PrivateUploadFiles("/var/lib/codomain/uploads");
    await sweepRecoveryRecords(
      database,
      "/var/lib/codomain-recovery",
      (id) => uploads.discardVerifiedAccount(id),
      "/var/lib/codomain-recovery-witness",
    );
    for (const directory of [
      "/var/lib/codomain-recovery",
      "/var/lib/codomain-recovery-witness",
    ]) {
      const names = await readdir(directory);
      for (const kind of ["owner-deletion", "mcp-security"]) {
        if (!names.some((name) => name.startsWith(`${kind}-`)))
          throw new Error(`Missing ${kind} record in ${directory}.`);
      }
    }
    if (
      await database
        .getRepository("PasswordAccount")
        .existsBy({ id: secondAccountId })
    )
      throw new Error("The deleted account still exists in the source.");
  } else if (process.argv[2] === "check-deleted") {
    const count = (name: string) => database.getRepository(name).count();
    const counts = {
      PasswordAccount: await count("PasswordAccount"),
      Site: await count("Site"),
      HostnameClaim: await count("HostnameClaim"),
      SiteVersion: await count("SiteVersion"),
      VerifiedBlob: await count("VerifiedBlob"),
    };
    const surviving = await database.getRepository("Site").find();
    if (
      Object.values(counts).some((value) => value !== 1) ||
      surviving[0]?.name !== "Restored" ||
      (await database
        .getRepository("FileReference")
        .countBy({ path: "index.html" })) !== 1
    ) {
      throw new Error(
        `The deleted account came back: ${JSON.stringify(counts)}.`,
      );
    }
    const secret = await new PostgresMcpCredentials(
      database.manager,
    ).authenticate(mcpSecret);
    const state = (
      await database
        .getRepository("McpCredential")
        .findOneByOrFail({ name: "Restore fixture" })
    ).state;
    if (secret || state !== "revoked")
      throw new Error("The revoked credential was restored as usable.");
  } else if (process.argv[2] === "check-floor") {
    const sites = await database.getRepository("PublishingSite").find();
    if (sites.length !== 1 || sites[0]?.lastVersionNumber !== 7) {
      throw new Error(
        "The restored target did not preserve the source version floor.",
      );
    }
  } else {
    const survivor = await seedAccount("Restored", "Restored customer content");
    await seedAccount("Second", "Second customer content");
    await database.getRepository("McpCredential").insert({
      id: randomUUID(),
      accountId: survivor.accountId,
      name: "Restore fixture",
      digest: createHash("sha256").update(mcpSecret).digest("hex"),
      state: "active",
      createdAt: now,
      expiresAt: null,
    });
    console.log(JSON.stringify(survivor));
  }
} finally {
  await database.destroy();
}
