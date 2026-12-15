import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PrivateUploadFiles } from "../modules/content/src/infrastructure/private-upload-files";

async function* chunks(...parts: string[]) {
  for (const part of parts) yield Buffer.from(part);
}

it("accepts only complete digest-matched files and installs content in its account directory", async () => {
  const directory = await mkdtemp(join(tmpdir(), "codomain-private-upload-"));
  const accountId = crypto.randomUUID();
  const uploadId = crypto.randomUUID();
  const bytes = Buffer.from("clean fixture");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const manifest = { size: bytes.length, sha256 };
  const signal = AbortSignal.timeout(5000);
  const store = new PrivateUploadFiles(directory);
  try {
    await expect(
      store.readStaged(uploadId, sha256, signal),
    ).resolves.toBeUndefined();
    await expect(
      store.stage(uploadId, manifest, chunks("incomplete"), signal),
    ).resolves.toEqual({ status: "length-mismatch" });
    await expect(
      store.stage(uploadId, manifest, chunks("clean fixture overflow"), signal),
    ).resolves.toEqual({ status: "length-mismatch" });
    await expect(
      store.stage(uploadId, manifest, chunks("other fixture"), signal),
    ).resolves.toEqual({ status: "hash-mismatch" });
    expect(await readdir(join(directory, "staging", uploadId))).toEqual([]);
    await expect(
      store.stage("../outside", manifest, chunks("clean fixture"), signal),
    ).rejects.toThrow("Invalid upload storage identifier");
    await expect(
      store.stage(
        uploadId,
        { ...manifest, sha256: "../outside" },
        chunks("clean fixture"),
        signal,
      ),
    ).rejects.toThrow("Invalid upload storage digest");
    const matching = [
      store.stage(uploadId, manifest, chunks("clean ", "fixture"), signal),
      store.stage(uploadId, manifest, chunks("clean fixture"), signal),
    ];
    expect(await Promise.all(matching)).toEqual([
      { status: "staged" },
      { status: "staged" },
    ]);
    expect(await readdir(join(directory, "staging", uploadId))).toEqual([
      sha256,
    ]);
    expect(await store.readStaged(uploadId, sha256, signal)).toEqual(bytes);
    await store.installVerified(uploadId, accountId, sha256);
    await store.installVerified(uploadId, accountId, sha256);
    expect(await store.stagedUploadIds()).toEqual([uploadId]);
    expect(await store.verifiedAccountIds()).toEqual([accountId]);
    expect(await store.verifiedHashes(accountId)).toEqual([sha256]);
    expect(await store.readVerified(accountId, sha256, signal)).toEqual(bytes);
    await store.discardStaged(uploadId);
    expect(await store.readStaged(uploadId, sha256, signal)).toBeUndefined();
    expect(
      await readFile(join(directory, "verified", accountId, sha256)),
    ).toEqual(bytes);
    await store.discardVerified(accountId, sha256);
    expect(await store.verifiedHashes(accountId)).toEqual([]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
