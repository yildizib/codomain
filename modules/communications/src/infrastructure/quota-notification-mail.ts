import { randomUUID } from "node:crypto";
import type { QuotaNotification } from "@codomain/contracts/notifications";
import { EntitySchema, In, LessThanOrEqual, type EntityManager } from "typeorm";

export interface QuotaMail {
  id: string;
  accountId: string;
  quota: QuotaNotification;
  state: "pending" | "queued" | "sent" | "failed" | "skipped";
  attempt: number;
  operationId: string | null;
  createdAt: Date;
  nextAttemptAt: Date;
  updatedAt: Date;
}

export const quotaNotificationMail = new EntitySchema<QuotaMail>({
  name: "QuotaNotificationMail",
  tableName: "communications_quota_mail",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    quota: { type: "jsonb" },
    state: { type: "varchar" },
    attempt: { type: "smallint" },
    operationId: {
      name: "operation_id",
      type: "uuid",
      nullable: true,
      unique: true,
    },
    createdAt: { name: "created_at", type: "timestamptz" },
    nextAttemptAt: { name: "next_attempt_at", type: "timestamptz" },
    updatedAt: { name: "updated_at", type: "timestamptz" },
  },
  indices: [
    { name: "ix_quota_mail_pending", columns: ["state", "nextAttemptAt"] },
  ],
});

export async function recordQuotaMail(
  manager: EntityManager,
  accountId: string,
  quota: QuotaNotification,
  now: Date,
) {
  await manager.getRepository(quotaNotificationMail).insert({
    id: randomUUID(),
    accountId,
    quota,
    state: "pending",
    attempt: 0,
    createdAt: now,
    nextAttemptAt: now,
    updatedAt: now,
  });
}

export async function queueDueQuotaMail(
  manager: EntityManager,
  now: Date,
  recordIntent: (
    transaction: EntityManager,
    operationId: string,
    createdAt: Date,
  ) => Promise<void>,
) {
  return manager.transaction(async (transaction) => {
    const repository = transaction.getRepository(quotaNotificationMail);
    const mail = await repository.findOne({
      where: { state: "pending", nextAttemptAt: LessThanOrEqual(now) },
      order: { nextAttemptAt: "ASC", id: "ASC" },
      lock: { mode: "pessimistic_write", onLocked: "skip_locked" },
    });
    if (!mail) return false;
    const operationId = randomUUID();
    await recordIntent(transaction, operationId, now);
    await repository.update(
      { id: mail.id },
      {
        state: "queued",
        attempt: mail.attempt + 1,
        operationId,
        updatedAt: now,
      },
    );
    return true;
  });
}

export function readQuotaMail(manager: EntityManager, operationId: string) {
  return manager
    .getRepository(quotaNotificationMail)
    .findOneBy({ operationId, state: "queued" });
}

export type QuotaMailOutcome = "sent" | "failed" | "transient" | "skipped";
const retryMinutes = [1, 5, 15, 30, 60];

export async function completeQuotaMail(
  manager: EntityManager,
  mail: QuotaMail,
  outcome: QuotaMailOutcome,
  now: Date,
) {
  if (!mail.operationId) throw new Error("Quota email has no active attempt.");
  const retry =
    outcome === "transient" ? retryMinutes[mail.attempt - 1] : undefined;
  const next =
    retry === undefined
      ? { state: outcome === "transient" ? ("failed" as const) : outcome }
      : {
          state: "pending" as const,
          nextAttemptAt: new Date(now.getTime() + retry * 60_000),
        };
  const result = await manager
    .getRepository(quotaNotificationMail)
    .update(
      { id: mail.id, operationId: mail.operationId, state: "queued" },
      { ...next, updatedAt: now },
    );
  if (result.affected !== 1)
    throw new Error("Quota email attempt was no longer current.");
}

export async function pruneQuotaMail(manager: EntityManager, now: Date) {
  const cutoff = new Date(now);
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 6);
  const endOfMonth = new Date(cutoff);
  endOfMonth.setUTCMonth(cutoff.getUTCMonth() + 1, 0);
  cutoff.setUTCDate(Math.min(now.getUTCDate(), endOfMonth.getUTCDate()));
  await manager.getRepository(quotaNotificationMail).delete({
    state: In(["sent", "failed", "skipped"]),
    updatedAt: LessThanOrEqual(cutoff),
  });
}
