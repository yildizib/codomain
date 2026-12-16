import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { link, mkdir, open, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export class PrivateExportFiles {
  constructor(private readonly root = "/var/lib/codomain/exports") {}

  async store(accountId: string, archiveId: string, stream: Readable) {
    const account = this.accountPath(accountId);
    const destination = this.archivePath(accountId, archiveId);
    const pending = join(account, `.${randomUUID()}.pending`);
    await mkdir(account, { recursive: true, mode: 0o700 });
    try {
      await pipeline(
        stream,
        createWriteStream(pending, { flags: "wx", mode: 0o600 }),
      );
      const file = await open(pending, "r");
      try {
        await file.sync();
      } finally {
        await file.close();
      }
      await link(pending, destination);
      const directory = await open(account, "r");
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
    } finally {
      await rm(pending, { force: true });
    }
  }

  async openDownload(accountId: string, archiveId: string) {
    try {
      const handle = await open(this.archivePath(accountId, archiveId), "r");
      try {
        const stats = await handle.stat();
        if (!stats.isFile())
          throw new Error("Private export is not a regular file.");
        return { handle, size: stats.size };
      } catch (error) {
        await handle.close();
        throw error;
      }
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return undefined;
      throw error;
    }
  }

  discard(accountId: string, archiveId: string) {
    return rm(this.archivePath(accountId, archiveId), { force: true });
  }

  discardAccount(accountId: string) {
    return rm(this.accountPath(accountId), { force: true, recursive: true });
  }

  private accountPath(accountId: string) {
    if (!uuid.test(accountId))
      throw new Error("Invalid private export account ID.");
    return join(this.root, accountId);
  }

  private archivePath(accountId: string, archiveId: string) {
    if (!uuid.test(archiveId))
      throw new Error("Invalid private export archive ID.");
    return join(this.accountPath(accountId), `${archiveId}.zip`);
  }
}
