export const versionRetention = {
  defaultLimit: 50,
  minimumLimit: 2,
  trashMilliseconds: 7 * 24 * 60 * 60 * 1000,
} as const;

export function planVersionRetention(
  retained: readonly { id: string; number: number }[],
  limit: number,
  liveVersionId: string | null,
  protectedResetTarget?: string,
  previousLimit = limit,
) {
  if (!Number.isSafeInteger(limit) || limit < versionRetention.minimumLimit)
    throw new RangeError("Invalid retained version limit.");
  if (retained.length < limit) return { status: "available" } as const;
  if (retained.length > limit || previousLimit > limit)
    return { status: "version-limit" } as const;

  let oldest: (typeof retained)[number] | undefined;
  for (const version of retained) {
    if (
      version.id !== liveVersionId &&
      (!oldest || version.number < oldest.number)
    )
      oldest = version;
  }
  if (!oldest) return { status: "version-limit" } as const;
  if (protectedResetTarget === oldest.id)
    return { status: "target-would-be-evicted" } as const;
  return { status: "available", evict: oldest.id } as const;
}
