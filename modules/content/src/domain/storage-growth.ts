import type { ManifestFile } from "./upload-manifest.js";

interface BlobReferences {
  size: number;
  account: number;
  site: number;
}

export function measureStorageGrowth(
  replacements: readonly ManifestFile[],
  replaced: ReadonlyMap<string, string>,
  references: ReadonlyMap<string, BlobReferences>,
) {
  const changes = new Map<string, { size: number; references: number }>();
  for (const file of replacements) {
    const addition = changes.get(file.sha256);
    changes.set(file.sha256, {
      size: file.size,
      references: (addition?.references ?? 0) + 1,
    });
    const previousHash = replaced.get(file.path);
    if (previousHash === undefined) continue;
    const existing = references.get(previousHash);
    if (!existing)
      throw new Error("Current draft references a missing content record.");
    const removal = changes.get(previousHash);
    changes.set(previousHash, {
      size: existing.size,
      references: (removal?.references ?? 0) - 1,
    });
  }

  let account = 0;
  let site = 0;
  for (const [sha256, change] of changes) {
    const stored = references.get(sha256);
    account += uniqueDelta(
      stored?.account ?? 0,
      change.references,
      change.size,
    );
    site += uniqueDelta(stored?.site ?? 0, change.references, change.size);
  }
  return { account, site };
}

function uniqueDelta(before: number, change: number, size: number): number {
  const after = before + change;
  if (after < 0) throw new Error("Content reference counts are inconsistent.");
  return (Number(after > 0) - Number(before > 0)) * size;
}
