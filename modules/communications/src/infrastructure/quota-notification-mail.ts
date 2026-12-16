import { randomUUID } from "node:crypto";
import type { QuotaNotification } from "@codomain/contracts/notifications";
import { EntitySchema, In, LessThanOrEqual, type EntityManager } from "typeorm";
import {
  mailRetentionCutoff,
  readMailDeliveryPolicy,
} from "./mail-delivery-policy.js";
import { quotaMailAttempt } from "./quota-mail-attempt.js";

export interface QuotaMail {
  id: string;
  accountId: string;
  quota: QuotaNotification;
  state: "pending" | "queued" | "sent" | "failed" | "skipped" | "resent";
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

export function quotaMailExpired(mail: QuotaMail, now: Date) {
  return (
    mail.quota.resource === "traffic" &&
    mail.createdAt.toISOString().slice(0, 7) !== now.toISOString().slice(0, 7)
  );
}

export async function readQuotaMailHistory(
  manager: EntityManager,
  now = new Date(),
) {
  const attempts = await manager.getRepository(quotaMailAttempt).find({
    order: { startedAt: "DESC", attemptId: "DESC" },
    take: 100,
  });
  const failedIds = attempts
    .filter(({ status }) => status === "failed")
    .map(({ mailId }) => mailId);
  const failed = failedIds.length
    ? await manager.getRepository(quotaNotificationMail).findBy({
        id: In(failedIds),
        state: "failed",
      })
    : [];
  const latestFailed = new Set(
    failed
      .filter((mail) => !quotaMailExpired(mail, now))
      .map(({ operationId }) => operationId),
  );
  return attempts.map((attempt) => ({
    ...attempt,
    resendable:
      attempt.status === "failed" && latestFailed.has(attempt.attemptId),
    template: "quota-notice" as const,
    startedAt: attempt.startedAt.toISOString(),
    finishedAt: attempt.finishedAt?.toISOString() ?? null,
    nextAttemptAt: attempt.nextAttemptAt?.toISOString() ?? null,
  }));
}

export async function resendFailedQuotaMail(
  manager: EntityManager,
  id: string,
  now: Date,
  currentQuota: (
    mail: QuotaMail,
  ) => Promise<Pick<QuotaNotification, "usedBytes" | "limitBytes"> | undefined>,
) {
  const repository = manager.getRepository(quotaNotificationMail);
  const mail = await repository.findOne({
    where: { id, state: "failed" },
    lock: { mode: "pessimistic_write" },
  });
  if (!mail || quotaMailExpired(mail, now)) return false;
  const current = await currentQuota(mail);
  if (
    !current ||
    BigInt(current.usedBytes) * 100n <
      BigInt(current.limitBytes) * BigInt(mail.quota.threshold)
  )
    return false;
  await recordQuotaMail(
    manager,
    mail.accountId,
    { ...mail.quota, ...current },
    now,
  );
  await repository.update(id, { state: "resent", updatedAt: now });
  return true;
}

export type QuotaMailOutcome = "sent" | "failed" | "transient" | "skipped";

export async function completeQuotaMail(
  manager: EntityManager,
  mail: QuotaMail,
  outcome: QuotaMailOutcome,
  now: Date,
  responseCode: number | null = null,
) {
  const operationId = mail.operationId;
  if (!operationId) throw new Error("Quota email has no active attempt.");
  return manager.transaction(async (transaction) => {
    const retry =
      outcome === "transient" && !quotaMailExpired(mail, now)
        ? (await readMailDeliveryPolicy(transaction)).retryMinutes[
            mail.attempt - 1
          ]
        : undefined;
    const next =
      retry === undefined
        ? { state: outcome === "transient" ? ("failed" as const) : outcome }
        : {
            state: "pending" as const,
            nextAttemptAt: new Date(now.getTime() + retry * 60_000),
          };
    const result = await transaction
      .getRepository(quotaNotificationMail)
      .update(
        { id: mail.id, operationId, state: "queued" },
        { ...next, updatedAt: now },
      );
    if (result.affected !== 1)
      throw new Error("Quota email attempt was no longer current.");
    if (outcome !== "skipped") {
      await transaction.getRepository(quotaMailAttempt).update(
        { attemptId: operationId, status: "processing" },
        {
          status:
            retry !== undefined
              ? "retrying"
              : outcome === "sent"
                ? "sent"
                : "failed",
          error:
            outcome === "transient"
              ? "smtp-temporary"
              : outcome === "failed"
                ? "smtp-rejected"
                : null,
          responseCode,
          finishedAt: now,
          nextAttemptAt: "nextAttemptAt" in next ? next.nextAttemptAt : null,
        },
      );
    }
  });
}

export async function pruneQuotaMail(manager: EntityManager, now: Date) {
  const cutoff = await mailRetentionCutoff(manager, now);
  await manager.getRepository(quotaNotificationMail).delete({
    state: In(["sent", "failed", "skipped", "resent"]),
    updatedAt: LessThanOrEqual(cutoff),
  });
}
