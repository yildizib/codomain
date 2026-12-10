import { randomUUID } from "crypto";
import { constants } from "fs";
import { lstat, mkdir, open, rename, unlink } from "fs/promises";
import path from "path";

const storageKey =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Root must be a private, administrator-controlled volume, never customer input. */
export async function storeCertificateBundle(
  root: string,
  certificate: string,
  privateKey: string,
): Promise<string> {
  const stat = await lstat(root);
  if (
    !path.isAbsolute(root) ||
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    (stat.mode & 0o077) !== 0
  )
    throw new Error("Unsafe certificate storage");
  const generations = path.join(root, "generations");
  await mkdir(generations, { mode: 0o700 }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    },
  );
  const dir = await lstat(generations);
  if (!dir.isDirectory() || dir.isSymbolicLink() || (dir.mode & 0o077) !== 0)
    throw new Error("Unsafe certificate storage");
  const key = randomUUID();
  const filename = path.join(generations, `${key}.pem`);
  const file = await open(
    filename,
    constants.O_WRONLY |
      constants.O_CREAT |
      constants.O_EXCL |
      constants.O_NOFOLLOW,
    0o600,
  );
  try {
    await file.writeFile(
      `${certificate.trim()}\n${privateKey.trim()}\n`,
      "utf8",
    );
    await file.sync();
  } catch (error) {
    await file.close();
    await unlink(filename).catch(() => undefined);
    throw error;
  }
  await file.close();
  const parent = await open(generations, constants.O_RDONLY);
  try {
    await parent.sync();
  } finally {
    await parent.close();
  }
  return key;
}

export function certificateBundlePath(root: string, key: string): string {
  if (!path.isAbsolute(root) || !storageKey.test(key))
    throw new Error("Invalid certificate storage key");
  return path.join(root, "generations", `${key}.pem`);
}

/** Switch only a generated domain filename; the loader never sees a partial bundle. */
export async function selectCertificateBundle(
  root: string,
  domainId: string,
  key: string | null,
): Promise<void> {
  if (!/^[1-9][0-9]{0,18}$/.test(domainId))
    throw new Error("Invalid domain ID");
  const rootStat = await lstat(root);
  if (
    !path.isAbsolute(root) ||
    !rootStat.isDirectory() ||
    rootStat.isSymbolicLink() ||
    (rootStat.mode & 0o077) !== 0
  )
    throw new Error("Unsafe certificate storage");
  const selected = path.join(root, "selected");
  await mkdir(selected, { mode: 0o700 }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    },
  );
  const selectedStat = await lstat(selected);
  if (
    !selectedStat.isDirectory() ||
    selectedStat.isSymbolicLink() ||
    (selectedStat.mode & 0o077) !== 0
  )
    throw new Error("Unsafe certificate storage");
  const target = path.join(selected, `${domainId}.pem`);
  if (key === null) {
    await unlink(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  } else {
    const source = await open(
      certificateBundlePath(root, key),
      constants.O_RDONLY | constants.O_NOFOLLOW,
    );
    let content: Buffer;
    try {
      const stat = await source.stat();
      if (!stat.isFile() || stat.size > 256 * 1024 || (stat.mode & 0o077) !== 0)
        throw new Error("Unsafe certificate storage");
      content = await source.readFile();
    } finally {
      await source.close();
    }
    // Temporary selection is outside the loader directory, and rename is atomic on the same volume.
    const temporary = path.join(root, `.selection-${randomUUID()}`);
    const file = await open(
      temporary,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,
      0o600,
    );
    try {
      await file.writeFile(content);
      await file.sync();
    } catch (error) {
      await file.close();
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
    await file.close();
    try {
      await rename(temporary, target);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  }
  const directory = await open(selected, constants.O_RDONLY);
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}
