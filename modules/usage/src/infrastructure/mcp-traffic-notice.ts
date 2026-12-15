import { EntitySchema, LessThan, type EntityManager } from "typeorm";
import { readTrafficNotices } from "./traffic-notices.js";

export const mcpTrafficNotices = new EntitySchema<{
  tokenId: string;
  day: string;
  threshold: number;
}>({
  name: "McpTrafficNotice",
  tableName: "usage_mcp_traffic_notice",
  columns: {
    tokenId: { name: "token_id", type: "uuid", primary: true },
    day: { type: "date", primary: true },
    threshold: { type: "smallint", primary: true },
  },
  indices: [{ name: "ix_mcp_traffic_notice_day", columns: ["day"] }],
});

export async function claimMcpTrafficNotices(
  manager: EntityManager,
  actor: { accountId: string; tokenId: string },
  now: Date,
) {
  const notices = await readTrafficNotices(manager, actor.accountId, now);
  const newestByThreshold = new Map(
    notices.map((notice) => [notice.threshold, notice]),
  );
  const day = now.toISOString().slice(0, 10);
  const claims = [...newestByThreshold.keys()]
    .sort((first, second) => first - second)
    .map((threshold) => ({ tokenId: actor.tokenId, day, threshold }));
  if (!claims.length) return [];
  const outcome = await manager
    .getRepository(mcpTrafficNotices)
    .createQueryBuilder()
    .insert()
    .values(claims)
    .orIgnore()
    .returning(["threshold"])
    .execute();
  const inserted: unknown = outcome.raw;
  if (!Array.isArray(inserted))
    throw new Error("Missing MCP quota claim results.");
  return inserted.flatMap((row: unknown) => {
    if (!row || typeof row !== "object" || !("threshold" in row)) return [];
    const threshold = row.threshold;
    if (threshold !== 80 && threshold !== 90 && threshold !== 100) return [];
    const notice = newestByThreshold.get(threshold);
    return notice ? [notice] : [];
  });
}

export async function pruneMcpTrafficNotices(
  manager: EntityManager,
  now: Date,
) {
  await manager.getRepository(mcpTrafficNotices).delete({
    day: LessThan(now.toISOString().slice(0, 10)),
  });
}
