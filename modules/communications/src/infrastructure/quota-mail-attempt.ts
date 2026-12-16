import { EntitySchema, type EntityManager } from "typeorm";
import type { QuotaMail } from "./quota-notification-mail.js";

export interface QuotaMailAttempt {
  attemptId: string;
  mailId: string;
  recipient: string;
  language: "en" | "tr";
  type: "quota-warning" | "quota-exhausted";
  status: "processing" | "sent" | "failed" | "retrying";
  retryCount: number;
  startedAt: Date;
  finishedAt: Date | null;
  nextAttemptAt: Date | null;
  error: "smtp-rejected" | "smtp-temporary" | null;
  responseCode: number | null;
  messageId: string;
}

export const quotaMailAttempt = new EntitySchema<QuotaMailAttempt>({
  name: "QuotaMailAttempt",
  tableName: "communications_quota_mail_attempt",
  columns: {
    attemptId: { name: "attempt_id", type: "uuid", primary: true },
    mailId: { name: "mail_id", type: "uuid" },
    recipient: { type: "varchar", length: 254 },
    language: { type: "varchar", length: 2 },
    type: { type: "varchar" },
    status: { type: "varchar" },
    retryCount: { name: "retry_count", type: "smallint" },
    startedAt: { name: "started_at", type: "timestamptz" },
    finishedAt: { name: "finished_at", type: "timestamptz", nullable: true },
    nextAttemptAt: {
      name: "next_attempt_at",
      type: "timestamptz",
      nullable: true,
    },
    error: { type: "varchar", nullable: true },
    responseCode: { name: "response_code", type: "integer", nullable: true },
    messageId: { name: "message_id", type: "varchar" },
  },
  indices: [{ name: "ix_quota_mail_attempt_started", columns: ["startedAt"] }],
});

export async function startQuotaMailAttempt(
  manager: EntityManager,
  mail: QuotaMail,
  recipient: { email: string; language: "en" | "tr" },
  messageId: string,
  now: Date,
) {
  if (!mail.operationId) throw new Error("Quota email has no active attempt.");
  await manager.getRepository(quotaMailAttempt).insert({
    attemptId: mail.operationId,
    mailId: mail.id,
    recipient: recipient.email,
    language: recipient.language,
    type: mail.quota.threshold === 100 ? "quota-exhausted" : "quota-warning",
    status: "processing",
    retryCount: mail.attempt - 1,
    startedAt: now,
    messageId,
  });
}

export async function readQuotaMailHistory(manager: EntityManager) {
  const attempts = await manager.getRepository(quotaMailAttempt).find({
    order: { startedAt: "DESC", attemptId: "DESC" },
    take: 100,
  });
  return attempts.map((attempt) => ({
    ...attempt,
    template: "quota-notice" as const,
    startedAt: attempt.startedAt.toISOString(),
    finishedAt: attempt.finishedAt?.toISOString() ?? null,
    nextAttemptAt: attempt.nextAttemptAt?.toISOString() ?? null,
  }));
}
