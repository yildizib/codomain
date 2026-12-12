import { createHash, randomUUID } from "crypto";
import { constants } from "fs";
import { open, link, unlink } from "fs/promises";
import { join } from "path";
import { Readable } from "stream";

const idPattern = /^[1-9][0-9]{0,18}$/;

export class UploadContentError extends Error {}

async function* uploadChunks(stream: Readable) {
  try {
    for await (const chunk of stream) yield chunk;
  } catch (error) {
    // Only a disconnect from reading the request is an ordinary interruption.
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ECONNRESET" || code === "ERR_STREAM_PREMATURE_CLOSE")
      throw new UploadContentError("Upload interrupted", { cause: error });
    throw error;
  }
}

/** Persist a server-identified slot without ever replacing an installed file. */
export async function writeQuarantineFile(
  root: string,
  uploadId: string,
  fileId: string,
  expectedSize: number,
  expectedSha256: string,
  stream: Readable,
  onCleanupFailure?: () => void,
): Promise<void> {
  if (
    !idPattern.test(uploadId) ||
    !idPattern.test(fileId) ||
    !Number.isSafeInteger(expectedSize) ||
    expectedSize < 0 ||
    !/^[a-f0-9]{64}$/.test(expectedSha256)
  )
    throw new Error("Invalid upload slot");

  // The root is a private, pre-provisioned mount, not a client-supplied path.
  const dir = await open(
    root,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  const final = join(root, `${uploadId}-${fileId}`);
  const temporary = join(root, `.${uploadId}-${fileId}-${randomUUID()}.tmp`);
  let created = false;
  try {
    const file = await open(
      temporary,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,
      0o600,
    );
    created = true;
    try {
      const hash = createHash("sha256");
      let size = 0;
      for await (const chunk of uploadChunks(stream)) {
        if (!Buffer.isBuffer(chunk) && !(chunk instanceof Uint8Array))
          throw new UploadContentError("Invalid stream chunk");
        size += chunk.length;
        if (size > expectedSize)
          throw new UploadContentError("Upload length mismatch");
        hash.update(chunk);
        let offset = 0;
        while (offset < chunk.length) {
          const result = await file.write(chunk, offset, chunk.length - offset);
          if (!result.bytesWritten) throw new Error("Incomplete write");
          offset += result.bytesWritten;
        }
      }
      if (size !== expectedSize || hash.digest("hex") !== expectedSha256)
        throw new UploadContentError("Upload content mismatch");
      await file.chmod(0o400);
      await file.sync();
    } finally {
      await file.close();
    }
    try {
      await link(temporary, final);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const existing = await open(
        final,
        constants.O_RDONLY | constants.O_NOFOLLOW,
      );
      try {
        const stat = await existing.stat();
        if (!stat.isFile() || stat.size !== expectedSize)
          throw new Error("Upload slot conflict");
        const hash = createHash("sha256");
        for await (const chunk of existing.createReadStream({
          autoClose: false,
        }))
          hash.update(chunk);
        if (hash.digest("hex") !== expectedSha256)
          throw new Error("Upload slot conflict");
        await existing.sync();
      } finally {
        await existing.close();
      }
    }
    await unlink(temporary);
    created = false;
    await dir.sync();
  } finally {
    if (created) await unlink(temporary).catch(() => onCleanupFailure?.());
    await dir.close();
  }
}
