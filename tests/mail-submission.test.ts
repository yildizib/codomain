import { expect, it, vi } from "vitest";
import {
  pruneMailSubmissions,
  readMailSubmissionHistory,
  trackMailSubmission,
} from "../modules/communications/src/infrastructure/mail-submission";
import { MailSubmission1765756807080 } from "../modules/communications/src/infrastructure/migrations/1765756807080-mail-submission";
import { saveMailDeliveryPolicy } from "../modules/communications/src/infrastructure/mail-delivery-policy";

it("records only delivery metadata before submission and masks ambiguous SMTP failures", async () => {
  const accountId = crypto.randomUUID();
  const context = {
    accountId,
    language: "tr",
    template: "reset-password",
  } as const;
  const recipient = "owner@example.test";
  const insert = vi.fn();
  const update = vi.fn();
  const find = vi.fn();
  const repository = { insert, update, find };
  const manager = { getRepository: () => repository } as unknown as Parameters<
    typeof trackMailSubmission
  >[0];
  const submit = vi.fn().mockImplementation(async (messageId: string) => {
    expect(insert).toHaveBeenLastCalledWith({
      attemptId: expect.any(String),
      recipient,
      ...context,
      messageId,
      status: "processing",
      startedAt: expect.any(Date),
    });
    return { outcome: "sent", responseCode: 250 };
  });
  expect(
    await trackMailSubmission(manager, recipient, context, submit),
  ).toEqual({
    outcome: "sent",
    responseCode: 250,
  });
  const first = insert.mock.calls[0]?.[0];
  expect(update).toHaveBeenLastCalledWith(first.attemptId, {
    status: "sent",
    error: null,
    responseCode: 250,
    finishedAt: expect.any(Date),
  });
  submit.mockRejectedValueOnce(new Error("private SMTP wire response"));
  await expect(
    trackMailSubmission(manager, recipient, context, submit),
  ).rejects.toThrow("SMTP submission could not be confirmed.");
  expect(update).toHaveBeenLastCalledWith(expect.any(String), {
    status: "failed",
    error: "smtp-unknown",
    finishedAt: expect.any(Date),
  });
  expect(JSON.stringify(update.mock.calls)).not.toContain("wire response");
  find.mockResolvedValue([
    {
      ...first,
      status: "sent",
      error: null,
      responseCode: 250,
      finishedAt: new Date(),
    },
  ]);
  const [row] = await readMailSubmissionHistory(manager);
  expect(row).toMatchObject({
    template: "reset-password",
    status: "sent",
    responseCode: 250,
  });
  expect(row).not.toHaveProperty("accountId");
  expect(row).not.toHaveProperty("text");
  insert.mockRejectedValueOnce(new Error("Metadata store unavailable"));
  submit.mockClear();
  await expect(
    trackMailSubmission(manager, recipient, context, submit),
  ).rejects.toThrow("Metadata store unavailable");
  expect(submit).not.toHaveBeenCalled();
});

it("expires only finished metadata and protects account deletion and migration rollback", async () => {
  const exists = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
  const remove = vi.fn();
  const upsert = vi.fn();
  const manager = {
    getRepository: () => ({
      delete: remove,
      exists,
      upsert,
      findOneBy: async () => ({
        settings: { retentionMonths: 3, retryMinutes: [] },
      }),
    }),
  } as unknown as Parameters<typeof pruneMailSubmissions>[0];
  await saveMailDeliveryPolicy(manager, {
    retentionMonths: 3,
    retryMinutes: [],
  });
  expect(upsert).toHaveBeenCalledExactlyOnceWith(
    { id: 1, settings: { retentionMonths: 3, retryMinutes: [] } },
    ["id"],
  );
  await pruneMailSubmissions(manager, new Date("2026-08-31T00:00:00Z"));
  expect(remove).toHaveBeenCalledWith({
    status: expect.objectContaining({ value: ["sent", "failed"] }),
    finishedAt: expect.objectContaining({
      value: new Date("2026-05-31T00:00:00Z"),
    }),
  });
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const migration = new MailSubmission1765756807080();
  const runner = { manager, createTable, dropTable } as unknown as Parameters<
    typeof migration.up
  >[0];
  await migration.up(runner);
  expect(createTable).toHaveBeenCalledWith(
    expect.objectContaining({
      foreignKeys: [
        expect.objectContaining({
          columnNames: ["account_id"],
          referencedTableName: "identity_account",
          onDelete: "CASCADE",
        }),
      ],
    }),
  );
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropTable).toHaveBeenCalledExactlyOnceWith(
    "communications_mail_submission",
  );
});
