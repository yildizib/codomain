import { mkdir, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { withRecoveryNfsMount } from "./recovery-mount.js";

export function withRecoveryStore<T>(
  destination: string,
  operation: (directory: string) => Promise<T>,
) {
  return withRecoveryNfsMount(destination, async (root) => {
    const lock = join(root, ".capture-lock");
    await mkdir(lock, { mode: 0o700 });
    try {
      return await operation(root);
    } finally {
      await rmdir(lock);
    }
  });
}
