import type { Redis } from "ioredis";

const prefix = "codomain:admin:scoped-restore-preview:";
export const scopedRestorePreviewTtlSeconds = 15 * 60;

export async function writeScopedRestorePreview(
  redis: Pick<Redis, "set">,
  digest: string,
  serializedPreview: string,
) {
  await redis.set(
    `${prefix}${digest}`,
    serializedPreview,
    "EX",
    scopedRestorePreviewTtlSeconds,
  );
}

export function readScopedRestorePreview(
  redis: Pick<Redis, "get">,
  digest: string,
) {
  return redis.get(`${prefix}${digest}`);
}
