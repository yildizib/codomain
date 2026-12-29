import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  link,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  statfs,
} from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const identifier = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest = /^[a-f0-9]{64}$/;
type StagingArea = "staging" | "restore-staging";
class InvalidUploadLength extends Error {}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

async function installFile(source: string, destination: string): Promise<void> {
  try {
    await link(source, destination);
  } catch (error) {
    if (!hasCode(error, "EEXIST")) throw error;
  }
}

export class PrivateUploadFiles {
  // The upload sweep removes every "staging" directory without an upload session.
  // A scoped restore has no session, so it stages in its own directory.
  constructor(
    private readonly root: string,
    private readonly staging: StagingArea = "staging",
  ) {
    if (!isAbsolute(root))
      throw new Error("Upload storage requires an absolute directory.");
  }

  async stage(
    uploadId: string,
    file: { size: number; sha256: string },
    input: AsyncIterable<Uint8Array>,
    signal: AbortSignal,
  ) {
    const directory = this.directory(this.staging, uploadId);
    const destination = this.contentPath(directory, file.sha256);
    const temporary = join(directory, `${randomUUID()}.part`);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const disk = await statfs(directory, { bigint: true });
    if (BigInt(file.size) > disk.bavail * disk.bsize)
      return { status: "staging-full" } as const;
    const hash = createHash("sha256");
    let received = 0;

    async function* checked() {
      for await (const bytes of input) {
        received += bytes.byteLength;
        if (received > file.size) throw new InvalidUploadLength();
        hash.update(bytes);
        yield bytes;
      }
    }

    try {
      await pipeline(
        Readable.from(checked()),
        createWriteStream(temporary, { flags: "wx", mode: 0o600 }),
        { signal },
      );
      if (received !== file.size) return { status: "length-mismatch" } as const;
      if (hash.digest("hex") !== file.sha256)
        return { status: "hash-mismatch" } as const;
      signal.throwIfAborted();
      await installFile(temporary, destination);
      return { status: "staged" } as const;
    } catch (error) {
      if (error instanceof InvalidUploadLength)
        return { status: "length-mismatch" } as const;
      if (hasCode(error, "ENOSPC")) return { status: "staging-full" } as const;
      throw error;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  async readStaged(uploadId: string, sha256: string, signal: AbortSignal) {
    try {
      return await readFile(
        this.contentPath(this.directory(this.staging, uploadId), sha256),
        { signal },
      );
    } catch (error) {
      if (hasCode(error, "ENOENT")) return undefined;
      throw error;
    }
  }

  async hasStaged(uploadId: string, sha256: string): Promise<boolean> {
    try {
      return (
        await stat(
          this.contentPath(this.directory(this.staging, uploadId), sha256),
        )
      ).isFile();
    } catch (error) {
      if (hasCode(error, "ENOENT")) return false;
      throw error;
    }
  }

  readVerified(
    accountId: string,
    sha256: string,
    signal: AbortSignal,
  ): Promise<Buffer> {
    return readFile(
      this.contentPath(this.directory("verified", accountId), sha256),
      { signal },
    );
  }

  streamVerified(accountId: string, sha256: string) {
    return createReadStream(
      this.contentPath(this.directory("verified", accountId), sha256),
    );
  }
  async hasVerified(
    accountId: string,
    sha256: string,
    size: number,
  ): Promise<boolean> {
    try {
      const file = await stat(
        this.contentPath(this.directory("verified", accountId), sha256),
      );
      return file.isFile() && file.size === size;
    } catch (error) {
      if (hasCode(error, "ENOENT")) return false;
      throw error;
    }
  }

  async installVerified(
    uploadId: string,
    accountId: string,
    sha256: string,
  ): Promise<void> {
    const directory = this.directory("verified", accountId);
    const source = this.contentPath(
      this.directory(this.staging, uploadId),
      sha256,
    );
    const destination = this.contentPath(directory, sha256);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await installFile(source, destination);
  }

  discardStaged(uploadId: string): Promise<void> {
    return rm(this.directory(this.staging, uploadId), {
      force: true,
      recursive: true,
    });
  }

  async stagedUploadIds(): Promise<string[]> {
    return this.uploadDirectories(this.staging);
  }

  async discardStagedBefore(cutoff: Date): Promise<void> {
    for (const id of await this.stagedUploadIds()) {
      try {
        const { mtime } = await stat(this.directory(this.staging, id));
        if (mtime < cutoff) await this.discardStaged(id);
      } catch (error) {
        // Its own run may remove the directory first.
        if (!hasCode(error, "ENOENT")) throw error;
      }
    }
  }

  async verifiedAccountIds({ strict = false } = {}): Promise<string[]> {
    return this.uploadDirectories("verified", strict);
  }

  async verifiedHashes(
    accountId: string,
    { strict = false } = {},
  ): Promise<string[]> {
    try {
      const entries = await readdir(this.directory("verified", accountId), {
        withFileTypes: true,
      });
      const verified = entries.filter(
        (entry) => entry.isFile() && digest.test(entry.name),
      );
      if (strict && verified.length !== entries.length) {
        throw new Error("Unexpected entry in restored verified storage.");
      }
      return verified.map((entry) => entry.name);
    } catch (error) {
      if (hasCode(error, "ENOENT")) return [];
      throw error;
    }
  }

  discardVerified(accountId: string, sha256: string): Promise<void> {
    return rm(this.contentPath(this.directory("verified", accountId), sha256), {
      force: true,
    });
  }

  discardVerifiedAccount(accountId: string): Promise<void> {
    return rm(this.directory("verified", accountId), {
      force: true,
      recursive: true,
    });
  }

  private async uploadDirectories(
    kind: "verified" | StagingArea,
    strict = false,
  ): Promise<string[]> {
    try {
      const folders = await readdir(join(this.root, kind), {
        withFileTypes: true,
      });
      const accounts = folders.filter(
        (entry) => entry.isDirectory() && identifier.test(entry.name),
      );
      if (strict && accounts.length !== folders.length) {
        throw new Error(
          "Unexpected account directory in restored verified storage.",
        );
      }
      return accounts.map((entry) => entry.name);
    } catch (error) {
      if (hasCode(error, "ENOENT")) return [];
      throw error;
    }
  }

  private directory(kind: "verified" | StagingArea, id: string): string {
    if (!identifier.test(id))
      throw new Error("Invalid upload storage identifier.");
    return join(this.root, kind, id);
  }

  private contentPath(directory: string, sha256: string): string {
    if (!digest.test(sha256)) throw new Error("Invalid upload storage digest.");
    return join(directory, sha256);
  }
}
