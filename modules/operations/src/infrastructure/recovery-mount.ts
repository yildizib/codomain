import { constants } from "node:fs";
import { open, readFile, realpath, statfs } from "node:fs/promises";

const nfsFilesystemType = 0x6969;

function isNfsMount(line: string, directory: string) {
  const [mount, filesystem] = line.split(" - ", 2);
  const mountPoint = mount
    ?.split(" ")[4]
    ?.replace(/\\([0-7]{3})/g, (_, code: string) =>
      String.fromCharCode(Number.parseInt(code, 8)),
    );
  const filesystemType = filesystem?.split(" ", 1)[0];
  return (
    mountPoint === directory &&
    (filesystemType === "nfs" || filesystemType === "nfs4")
  );
}

export async function verifyRecoveryNfsMount(directory: string) {
  const target = await realpath(directory);
  const mounts = await readFile("/proc/self/mountinfo", "utf8");
  if (
    target === "/" ||
    !mounts.split("\n").some((line) => isNfsMount(line, target)) ||
    (await statfs(target)).type !== nfsFilesystemType
  ) {
    throw new Error("The independent NFS recovery mount is unavailable.");
  }
}

export async function withRecoveryNfsMount<T>(
  directory: string,
  operation: (mountedDirectory: string) => Promise<T>,
) {
  const target = await realpath(directory);
  const mount = await open(
    target,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    await verifyRecoveryNfsMount(target);
    const pinned = `/proc/self/fd/${mount.fd}`;
    if ((await statfs(pinned)).type !== nfsFilesystemType) {
      throw new Error("The independent NFS recovery mount is unavailable.");
    }
    return await operation(pinned);
  } finally {
    await mount.close();
  }
}
