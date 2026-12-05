import { createHash } from "crypto";
import { constants } from "fs";
import { mkdir, open, rm } from "fs/promises";
import { connect } from "net";
import { join } from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";

export type SealFile = {
  id: string;
  path: string;
  size: number;
  sha256: string;
};
export type SealManifest = {
  fileId: string;
  path: string;
  size: number;
  sha256: string;
}[];
const id = /^[1-9][0-9]{0,18}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function scan(
  host: string,
  port: number,
  source: Readable,
): Promise<void> {
  const socket = connect({ host, port, allowHalfOpen: true });
  socket.setTimeout(120000, () => socket.destroy(new Error("Scanner timeout")));
  const response = (async () => {
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of socket) {
      length += chunk.length;
      if (length > 4096) throw new Error("Invalid scanner response");
      chunks.push(chunk);
    }
    if (Buffer.concat(chunks).toString() !== "stream: OK\0")
      throw new Error("Scan failed or incomplete");
  })();
  async function* framed() {
    yield Buffer.from("zINSTREAM\0");
    for await (const chunk of source) {
      const bytes = Buffer.from(chunk);
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      yield size;
      yield bytes;
    }
    yield Buffer.alloc(4);
  }
  try {
    await Promise.all([pipeline(Readable.from(framed()), socket), response]);
  } finally {
    socket.destroy();
    source.destroy();
  }
}

export async function scanAndSeal(
  input: {
    uploadId: string;
    operationId: string;
    leaseToken: string;
    storageKey: string;
    files: SealFile[];
  },
  options: {
    quarantineRoot: string;
    contentRoot: string;
    clamHost: string;
    clamPort: number;
  },
): Promise<{ storageKey: string; manifest: SealManifest }> {
  if (
    !id.test(input.uploadId) ||
    !id.test(input.operationId) ||
    !uuid.test(input.leaseToken) ||
    !uuid.test(input.storageKey) ||
    !Array.isArray(input.files) ||
    !input.files.length ||
    input.files.length > 1000
  )
    throw new Error("Invalid scan input");
  const seenPaths = new Set<string>();
  const seenIds = new Set<string>();
  for (const file of input.files) {
    if (
      !id.test(file.id) ||
      seenIds.has(file.id) ||
      typeof file.path !== "string" ||
      file.path.length > 1024 ||
      /[\\\x00-\x1f\x7f]/.test(file.path) ||
      file.path
        .split("/")
        .some((part) => !part || part === "." || part === "..") ||
      seenPaths.has(file.path) ||
      !Number.isSafeInteger(file.size) ||
      file.size < 0 ||
      file.size > 536870912 ||
      !/^[a-f0-9]{64}$/.test(file.sha256)
    )
      throw new Error("Invalid manifest");
    seenPaths.add(file.path);
    seenIds.add(file.id);
  }
  const root = await open(
    options.contentRoot,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  const storageKey = input.storageKey;
  const directory = join(options.contentRoot, storageKey);
  let made = false;
  try {
    await mkdir(directory, { mode: 0o700 });
    made = true;
    const dir = await open(
      directory,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    );
    try {
      const manifest: SealManifest = [];
      for (const entry of input.files) {
        const source = await open(
          join(options.quarantineRoot, `${input.uploadId}-${entry.id}`),
          constants.O_RDONLY | constants.O_NOFOLLOW,
        );
        try {
          const stat = await source.stat();
          if (!stat.isFile() || stat.size !== entry.size)
            throw new Error("Quarantine size mismatch");
          const target = await open(
            join(directory, entry.id),
            constants.O_WRONLY |
              constants.O_CREAT |
              constants.O_EXCL |
              constants.O_NOFOLLOW,
            0o600,
          );
          try {
            let count = 0;
            const hash = createHash("sha256");
            for await (const chunk of source.createReadStream({
              autoClose: false,
            })) {
              count += chunk.length;
              if (count > entry.size)
                throw new Error("Quarantine size mismatch");
              hash.update(chunk);
              let offset = 0;
              while (offset < chunk.length) {
                const result = await target.write(
                  chunk,
                  offset,
                  chunk.length - offset,
                );
                if (!result.bytesWritten) throw new Error("Incomplete write");
                offset += result.bytesWritten;
              }
            }
            if (count !== entry.size || hash.digest("hex") !== entry.sha256)
              throw new Error("Quarantine digest mismatch");
            await target.chmod(0o400);
            await target.sync();
          } finally {
            await target.close();
          }
        } finally {
          await source.close();
        }
        const sealed = await open(
          join(directory, entry.id),
          constants.O_RDONLY | constants.O_NOFOLLOW,
        );
        try {
          await scan(
            options.clamHost,
            options.clamPort,
            sealed.createReadStream({ autoClose: false }),
          );
        } finally {
          await sealed.close();
        }
        manifest.push({
          fileId: entry.id,
          path: entry.path,
          size: entry.size,
          sha256: entry.sha256,
        });
      }
      const manifestFile = await open(
        join(directory, "manifest.json"),
        constants.O_WRONLY |
          constants.O_CREAT |
          constants.O_EXCL |
          constants.O_NOFOLLOW,
        0o400,
      );
      try {
        await manifestFile.writeFile(JSON.stringify(manifest));
        await manifestFile.sync();
      } finally {
        await manifestFile.close();
      }
      await dir.sync();
      await root.sync();
      return { storageKey, manifest };
    } finally {
      await dir.close();
    }
  } catch (error) {
    if (made) await rm(directory, { recursive: true, force: true });
    throw error;
  } finally {
    await root.close();
  }
}
