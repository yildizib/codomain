import { randomUUID } from "node:crypto";
import type { SubmittedMailTemplate } from "@codomain/contracts/mail-delivery";
import { EntitySchema, In, LessThanOrEqual, type EntityManager } from "typeorm";
import { mailRetentionCutoff } from "./mail-delivery-policy.js";

export interface MailSubmission {
  attemptId: string;
  accountId: string | null;
  recipient: string;
  language: "en" | "tr";
  template: SubmittedMailTemplate;
  messageId: string;
  status: "processing" | "sent" | "failed";
  error: "smtp-rejected" | "smtp-temporary" | "smtp-unknown" | null;
  responseCode: number | null;
  startedAt: Date;
  finishedAt: Date | null;
}

export const mailSubmission = new EntitySchema<MailSubmission>({
  name: "MailSubmission",
  tableName: "communications_mail_submission",
  columns: {
    attemptId: { name: "attempt_id", type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid", nullable: true },
    recipient: { type: "varchar", length: 254 },
    language: { type: "varchar", length: 2 },
    template: { type: "varchar" },
    messageId: { name: "message_id", type: "varchar" },
    status: { type: "varchar" },
    error: { type: "varchar", nullable: true },
    responseCode: { name: "response_code", type: "integer", nullable: true },
    startedAt: { name: "started_at", type: "timestamptz" },
    finishedAt: { name: "finished_at", type: "timestamptz", nullable: true },
  },
  indices: [
    { name: "ix_mail_submission_started", columns: ["startedAt"] },
    { name: "ix_mail_submission_account", columns: ["accountId"] },
  ],
});

export interface MailSubmissionContext {
  template: SubmittedMailTemplate;
  language: "en" | "tr";
  accountId?: string;
}
export interface SmtpReceipt {
  outcome: "sent" | "failed" | "transient";
  responseCode: number | null;
}

export async function trackMailSubmission(
  manager: EntityManager,
  recipient: string,
  { accountId, language, template }: MailSubmissionContext,
  submit: (messageId: string) => Promise<SmtpReceipt>,
) {
  const repository = manager.getRepository(mailSubmission);
  const attemptId = randomUUID();
  const messageId = `<${attemptId}@codomain.invalid>`;
  await repository.insert({
    attemptId,
    accountId: accountId ?? null,
    recipient,
    language,
    template,
    messageId,
    status: "processing",
    startedAt: new Date(),
  });
  let receipt: SmtpReceipt;
  try {
    receipt = await submit(messageId);
  } catch {
    await repository.update(attemptId, {
      status: "failed",
      error: "smtp-unknown",
      finishedAt: new Date(),
    });
    throw new Error("SMTP submission could not be confirmed.");
  }
  const { outcome, responseCode } = receipt;
  await repository.update(attemptId, {
    status: outcome === "sent" ? "sent" : "failed",
    responseCode,
    error:
      outcome === "sent"
        ? null
        : outcome === "transient"
          ? "smtp-temporary"
          : "smtp-rejected",
    finishedAt: new Date(),
  });
  return receipt;
}

export async function readMailSubmissionHistory(manager: EntityManager) {
  const rows = await manager.getRepository(mailSubmission).find({
    order: { startedAt: "DESC", attemptId: "DESC" },
    take: 100,
  });
  return rows.map((row) => ({
    attemptId: row.attemptId,
    recipient: row.recipient,
    language: row.language,
    template: row.template,
    messageId: row.messageId,
    status: row.status,
    error: row.error,
    responseCode: row.responseCode,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  }));
}

export async function pruneMailSubmissions(manager: EntityManager, now: Date) {
  await manager.getRepository(mailSubmission).delete({
    status: In(["sent", "failed"]),
    finishedAt: LessThanOrEqual(await mailRetentionCutoff(manager, now)),
  });
}
