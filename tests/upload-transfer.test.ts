import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, vi } from "vitest";
import { PrivateUploadFiles } from "../modules/content/src/infrastructure/private-upload-files";
import { UploadTransfer } from "../modules/content/src/infrastructure/upload-transfer";

it("stages only an admitted file, resumes from complete files, and fences a revoked transfer", async () => {
  const root = await mkdtemp(join(tmpdir(), "codomain-upload-transfer-"));
  const privateFiles = new PrivateUploadFiles(root);
  const actor = {
    accountId: crypto.randomUUID(),
    tokenId: crypto.randomUUID(),
  };
  const siteId = crypto.randomUUID();
  const uploadId = crypto.randomUUID();
  const bytes = Buffer.from("content");
  const file = {
    path: "index.html",
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  const destination = { siteId, uploadId, sha256: file.sha256 };
  const signal = AbortSignal.timeout(5_000);
  const deadline = new Date(Date.now() + 30_000);
  const available = {
    status: "available",
    upload: { expiresAt: deadline, processingUntil: deadline, missing: [file] },
  };
  const inspect = vi.fn().mockResolvedValue(available);
  const start = vi.fn().mockResolvedValue({ status: "processing", deadline });
  const transfer = new UploadTransfer({ inspect, start }, privateFiles);
  async function* data() {
    yield bytes;
  }
  try {
    expect(
      await transfer.receive(
        actor,
        { ...destination, sha256: "a".repeat(64) },
        data(),
        signal,
      ),
    ).toEqual({ status: "not-found" });
    expect(start).not.toHaveBeenCalled();
    expect(await transfer.prepareCommit(actor, siteId, uploadId)).toMatchObject(
      { status: "files-missing" },
    );
    expect(await transfer.receive(actor, destination, data(), signal)).toEqual({
      status: "staged",
    });
    expect(start).toHaveBeenCalledWith(actor, siteId, uploadId, "transfer");
    expect(await transfer.resume(actor, siteId, uploadId)).toMatchObject({
      status: "available",
      missing: [],
      processingUntil: deadline.toISOString(),
    });
    expect(await transfer.prepareCommit(actor, siteId, uploadId)).toEqual({
      status: "queued",
      siteId,
      uploadId,
    });
    inspect
      .mockResolvedValueOnce(available)
      .mockResolvedValueOnce({ status: "not-found" });
    expect(await transfer.receive(actor, destination, data(), signal)).toEqual({
      status: "not-found",
    });
    expect(await privateFiles.hasStaged(uploadId, file.sha256)).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
