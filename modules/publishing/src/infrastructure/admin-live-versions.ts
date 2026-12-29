import { In, IsNull, Not, type EntityManager } from "typeorm";
import { publishingSites } from "./publishing-site.js";
import { siteVersions } from "./site-version.js";

export async function readLiveVersionNumbers(
  manager: EntityManager,
  siteIds: readonly string[],
) {
  const numbers = new Map<string, number>();
  if (siteIds.length === 0) return numbers;
  const live = await manager.getRepository(publishingSites).find({
    where: { siteId: In([...siteIds]), liveVersionId: Not(IsNull()) },
    select: { siteId: true, liveVersionId: true },
  });
  const ids = live.flatMap(({ liveVersionId }) =>
    liveVersionId ? [liveVersionId] : [],
  );
  if (ids.length === 0) return numbers;
  const versions = new Map(
    (
      await manager.getRepository(siteVersions).find({
        where: { id: In(ids) },
        select: { id: true, number: true },
      })
    ).map(({ id, number }) => [id, number]),
  );
  for (const { siteId, liveVersionId } of live) {
    const number = liveVersionId ? versions.get(liveVersionId) : undefined;
    if (number !== undefined) numbers.set(siteId, number);
  }
  return numbers;
}
