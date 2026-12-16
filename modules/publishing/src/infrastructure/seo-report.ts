import { randomUUID } from "node:crypto";
import { EntitySchema, In, LessThanOrEqual, type EntityManager } from "typeorm";

export interface SeoReportRow {
  versionId: string;
  status: "pending" | "running" | "completed" | "failed";
  report: object | null;
  claimId: string | null;
  attempts: number;
  nextAt: Date;
  analyzedAt: Date | null;
}

export const seoReports = new EntitySchema<SeoReportRow>({
  name: "SeoReport",
  tableName: "publishing_seo_report",
  columns: {
    versionId: { name: "version_id", type: "uuid", primary: true },
    status: { type: "varchar" },
    report: { type: "jsonb", nullable: true },
    claimId: { name: "claim_id", type: "uuid", nullable: true },
    attempts: { type: "integer" },
    nextAt: { name: "next_at", type: "timestamptz" },
    analyzedAt: { name: "analyzed_at", type: "timestamptz", nullable: true },
  },
  indices: [{ name: "ix_publishing_seo_due", columns: ["status", "nextAt"] }],
});

export async function scheduleSeoReport(
  manager: EntityManager,
  versionId: string,
  now: Date,
  rerun = false,
) {
  const reports = manager.getRepository(seoReports);
  await reports
    .createQueryBuilder()
    .insert()
    .values({
      versionId,
      status: "pending",
      nextAt: now,
      attempts: 0,
    })
    .orIgnore()
    .execute();
  if (rerun)
    await reports.update(
      { versionId, status: In(["completed", "failed"]) },
      { status: "pending", nextAt: now, attempts: 0, claimId: null },
    );
}

export function readSeoReport(manager: EntityManager, versionId: string) {
  return manager.getRepository(seoReports).findOneBy({ versionId });
}

export function claimSeoReport(manager: EntityManager, now: Date) {
  return manager.transaction(async (transaction) => {
    const reports = transaction.getRepository(seoReports);
    const next = await reports.findOne({
      where: {
        status: In(["pending", "running"]),
        nextAt: LessThanOrEqual(now),
      },
      order: { nextAt: "ASC", versionId: "ASC" },
      lock: { mode: "pessimistic_write", onLocked: "skip_locked" },
    });
    if (!next) return undefined;
    if (next.attempts >= 3) {
      await reports.update(next.versionId, { status: "failed", claimId: null });
      return undefined;
    }
    const claim = { claimId: randomUUID(), attempts: next.attempts + 1 };
    await reports.update(next.versionId, {
      ...claim,
      status: "running",
      nextAt: new Date(now.getTime() + 10 * 60_000),
    });
    return { versionId: next.versionId, ...claim };
  });
}

export async function rescheduleRestoredSeoReports(
  manager: EntityManager,
  now: Date,
) {
  await manager
    .getRepository(seoReports)
    .update(
      { status: In(["pending", "running"]) },
      { status: "pending", claimId: null, nextAt: now, attempts: 0 },
    );
}

export async function finishSeoReport(
  manager: EntityManager,
  claim: { versionId: string; claimId: string; attempts: number },
  report: object | undefined,
  now: Date,
) {
  const result = await manager.getRepository(seoReports).update(
    { versionId: claim.versionId, claimId: claim.claimId, status: "running" },
    report
      ? { status: "completed", report, analyzedAt: now, claimId: null }
      : {
          status: claim.attempts < 3 ? "pending" : "failed",
          claimId: null,
          nextAt: new Date(now.getTime() + 60_000),
        },
  );
  return result.affected === 1;
}
