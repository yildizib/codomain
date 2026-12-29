import { mkdir, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { withRecoveryNfsMount } from "./recovery-mount.js";

export async function withRecoveryLock<T>(
  lock: string,
  operation: () => Promise<T>,
) {
  await mkdir(lock, { mode: 0o700 });
  try {
    return await operation();
  } finally {
    await rmdir(lock);
  }
}

export function withRecoveryStore<T>(
  destination: string,
  operation: (directory: string) => Promise<T>,
) {
  return withRecoveryNfsMount(destination, (root) =>
    withRecoveryLock(join(root, ".capture-lock"), () => operation(root)),
  );
}
