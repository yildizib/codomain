import { expect, it, vi } from "vitest";
import {
  completeQuotaMail,
  pruneQuotaMail,
  queueDueQuotaMail,
  readQuotaMail,
  readQuotaMailHistory,
  resendFailedQuotaMail,
  type QuotaMail,
} from "../modules/communications/src/infrastructure/quota-notification-mail";
import { submitTrafficQuotaMail } from "../apps/worker/src/traffic-quota-mail";
import { startQuotaMailAttempt } from "../modules/communications/src/infrastructure/quota-mail-attempt";
import { MailDelivery1765756807070 } from "../modules/communications/src/infrastructure/migrations/1765756807070-mail-delivery";

const now = new Date("2026-12-16T00:00:00Z");
const mail: QuotaMail = {
  id: "message",
  accountId: "owner",
  operationId: "operation",
  quota: {
    resource: "traffic",
    scope: "pool",
    siteId: null,
    threshold: 100,
    usedBytes: "120",
    limitBytes: "100",
  },
  state: "queued",
  attempt: 1,
  createdAt: now,
  updatedAt: now,
  nextAttemptAt: now,
};

it("keeps SMTP attempt history limited to metadata and makes rollback preserve delivery evidence", async () => {
  const insert = vi.fn();
  const repository = {
    insert,
    find: vi.fn(),
    exists: vi.fn().mockResolvedValue(false),
  };
  const manager = { getRepository: () => repository } as unknown as Parameters<
    typeof startQuotaMailAttempt
  >[0];
  const recipient = { email: "fixture@example.test", language: "tr" } as const;
  await expect(
    startQuotaMailAttempt(
      manager,
      { ...mail, operationId: null },
      recipient,
      "<fixture>",
      now,
    ),
  ).rejects.toThrow("no active attempt");
  await startQuotaMailAttempt(manager, mail, recipient, "<fixture>", now);
  expect(insert).toHaveBeenCalledExactlyOnceWith({
    attemptId: "operation",
    mailId: "message",
    recipient: recipient.email,
    language: "tr",
    type: "quota-exhausted",
    status: "processing",
    retryCount: 0,
    startedAt: now,
    messageId: "<fixture>",
  });
  repository.find.mockResolvedValue([
    { ...insert.mock.calls[0]?.[0], finishedAt: null, nextAttemptAt: null },
  ]);
  expect(await readQuotaMailHistory(manager)).toEqual([
    expect.objectContaining({
      template: "quota-notice",
      startedAt: now.toISOString(),
      finishedAt: null,
    }),
  ]);
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const runner = { manager, createTable, dropTable } as unknown as Parameters<
    MailDelivery1765756807070["up"]
  >[0];
  const migration = new MailDelivery1765756807070();
  await migration.up(runner);
  expect(createTable).toHaveBeenCalledTimes(2);
  expect(createTable).toHaveBeenLastCalledWith(
    expect.objectContaining({
      name: "communications_quota_mail_attempt",
      foreignKeys: [expect.objectContaining({ onDelete: "CASCADE" })],
    }),
  );
  repository.exists.mockResolvedValueOnce(true);
  await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
  expect(dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(dropTable.mock.calls).toEqual([
    ["communications_quota_mail_attempt"],
    ["communications_mail_delivery_policy"],
  ]);
});

it("marks only the latest failed attempt for a current, unresent quota email as selectable", async () => {
  const failedAttempt = {
    mailId: mail.id,
    attemptId: mail.operationId,
    status: "failed",
    startedAt: now,
  };
  const find = vi
    .fn()
    .mockResolvedValue([
      failedAttempt,
      { ...failedAttempt, attemptId: "older" },
    ]);
  const findBy = vi.fn().mockResolvedValue([{ ...mail, state: "failed" }]);
  const manager = {
    getRepository: () => ({ find, findBy }),
  } as unknown as Parameters<typeof readQuotaMailHistory>[0];
  const flags = async (at: Date) =>
    (await readQuotaMailHistory(manager, at)).map(
      ({ resendable }) => resendable,
    );
  expect(await flags(now)).toEqual([true, false]);
  expect(findBy).toHaveBeenLastCalledWith(
    expect.objectContaining({ state: "failed" }),
  );
  expect(await flags(new Date("2027-01-01T00:00:00Z"))).toEqual([false, false]);
  findBy.mockResolvedValueOnce([]);
  expect(await flags(now)).toEqual([false, false]);
});

it("claims due mail in the same transaction as durable dispatch and schedules only bounded retries", async () => {
  const repository = {
    findOne: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(mail),
    findOneBy: vi.fn().mockResolvedValue(mail),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    delete: vi.fn(),
  };
  const policy = { findOneBy: vi.fn().mockResolvedValue(null) };
  const attempt = { update: vi.fn() };
  const transaction = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "MailDeliveryPolicy"
        ? policy
        : options.name === "QuotaMailAttempt"
          ? attempt
          : repository,
  };
  const manager = {
    ...transaction,
    transaction: (perform: (scoped: typeof transaction) => unknown) =>
      perform(transaction),
  } as unknown as Parameters<typeof readQuotaMail>[0];
  const record = vi.fn();
  expect(await queueDueQuotaMail(manager, now, record)).toBe(false);
  expect(record).not.toHaveBeenCalled();
  expect(await queueDueQuotaMail(manager, now, record)).toBe(true);
  expect(record).toHaveBeenCalledWith(transaction, expect.any(String), now);
  expect(repository.update).toHaveBeenLastCalledWith(
    { id: mail.id },
    expect.objectContaining({ state: "queued", attempt: 2 }),
  );
  expect(await readQuotaMail(manager, "operation")).toEqual(mail);
  const current = {
    id: mail.id,
    operationId: mail.operationId,
    state: "queued",
  };
  await completeQuotaMail(manager, mail, "transient", now);
  expect(repository.update).toHaveBeenLastCalledWith(current, {
    state: "pending",
    updatedAt: now,
    nextAttemptAt: new Date(now.getTime() + 60_000),
  });
  expect(attempt.update).toHaveBeenLastCalledWith(
    { attemptId: "operation", status: "processing" },
    expect.objectContaining({ status: "retrying", error: "smtp-temporary" }),
  );
  policy.findOneBy.mockResolvedValueOnce({
    settings: { retryMinutes: [3], retentionMonths: 6 },
  });
  await completeQuotaMail(manager, mail, "transient", now, 451);
  expect(attempt.update).toHaveBeenLastCalledWith(
    { attemptId: "operation", status: "processing" },
    expect.objectContaining({
      responseCode: 451,
      nextAttemptAt: new Date(now.getTime() + 180_000),
    }),
  );
  await completeQuotaMail(manager, { ...mail, attempt: 6 }, "transient", now);
  expect(repository.update).toHaveBeenLastCalledWith(current, {
    state: "failed",
    updatedAt: now,
  });
  const nextMonth = new Date("2027-01-01T00:00:00Z");
  await completeQuotaMail(manager, mail, "transient", nextMonth);
  expect(repository.update).toHaveBeenLastCalledWith(current, {
    state: "failed",
    updatedAt: nextMonth,
  });
  await completeQuotaMail(manager, mail, "sent", now);
  expect(repository.update).toHaveBeenLastCalledWith(current, {
    state: "sent",
    updatedAt: now,
  });
  repository.update.mockResolvedValueOnce({ affected: 0 });
  await expect(completeQuotaMail(manager, mail, "sent", now)).rejects.toThrow(
    "no longer current",
  );
  await pruneQuotaMail(manager, new Date("2026-08-31T00:00:00Z"));
  expect(repository.delete).toHaveBeenCalledWith({
    state: expect.objectContaining({
      value: ["sent", "failed", "skipped", "resent"],
    }),
    updatedAt: expect.objectContaining({
      value: new Date("2026-02-28T00:00:00Z"),
    }),
  });
});

it("resends a currently relevant failed traffic message once, preserving the original history", async () => {
  const repository = {
    findOne: vi.fn().mockResolvedValue({ ...mail, state: "failed" }),
    insert: vi.fn(),
    update: vi.fn(),
  };
  const manager = { getRepository: () => repository } as unknown as Parameters<
    typeof resendFailedQuotaMail
  >[0];
  const current = vi
    .fn()
    .mockResolvedValue({ usedBytes: "190", limitBytes: "200" });
  expect(await resendFailedQuotaMail(manager, mail.id, now, current)).toBe(
    false,
  );
  expect(repository.insert).not.toHaveBeenCalled();
  current.mockResolvedValue({ usedBytes: "220", limitBytes: "200" });
  expect(await resendFailedQuotaMail(manager, mail.id, now, current)).toBe(
    true,
  );
  expect(repository.findOne).toHaveBeenLastCalledWith({
    where: { id: mail.id, state: "failed" },
    lock: { mode: "pessimistic_write" },
  });
  expect(repository.insert).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      id: expect.any(String),
      state: "pending",
      attempt: 0,
      quota: { ...mail.quota, usedBytes: "220", limitBytes: "200" },
    }),
  );
  expect(repository.insert.mock.calls[0]?.[0].id).not.toBe(mail.id);
  expect(repository.update).toHaveBeenCalledExactlyOnceWith(mail.id, {
    state: "resent",
    updatedAt: now,
  });
  repository.findOne.mockResolvedValueOnce(null);
  expect(await resendFailedQuotaMail(manager, mail.id, now, current)).toBe(
    false,
  );
  expect(
    await resendFailedQuotaMail(
      manager,
      mail.id,
      new Date("2027-01-01T00:00:00Z"),
      current,
    ),
  ).toBe(false);
  expect(repository.insert).toHaveBeenCalledTimes(1);
});

it("rechecks email preferences and localizes mandatory mail with a stable message ID", async () => {
  const lookup = vi
    .fn()
    .mockResolvedValue({ email: "recipient@example.test", language: "tr" });
  const getRepository = ({ options }: { options: { name: string } }) =>
    options.name === "PasswordAccount"
      ? { findOne: lookup }
      : { findOneBy: vi.fn().mockResolvedValue({ enabled: false }) };
  const manager = { getRepository } as unknown as Parameters<
    typeof submitTrafficQuotaMail
  >[0];
  const send = vi.fn().mockResolvedValue("sent");
  expect(
    await submitTrafficQuotaMail(
      manager,
      { ...mail, quota: { ...mail.quota, threshold: 80 } },
      send,
    ),
  ).toBe("skipped");
  expect(send).not.toHaveBeenCalled();
  expect(await submitTrafficQuotaMail(manager, mail, send)).toBe("sent");
  expect(send).toHaveBeenCalledWith(
    {
      to: "recipient@example.test",
      subject: "Codomain: Hesap trafik havuzu %100 eşiğine ulaştı",
      text: expect.stringContaining("120 / 100"),
      messageId: "<message@codomain.invalid>",
    },
    { email: "recipient@example.test", language: "tr" },
  );
  lookup.mockResolvedValueOnce(null);
  expect(await submitTrafficQuotaMail(manager, mail, send)).toBe("skipped");
  expect(send).toHaveBeenCalledOnce();
});
