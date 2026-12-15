import { expect, it, vi } from "vitest";
import {
  completeQuotaMail,
  pruneQuotaMail,
  queueDueQuotaMail,
  readQuotaMail,
  type QuotaMail,
} from "../modules/communications/src/infrastructure/quota-notification-mail";
import { submitTrafficQuotaMail } from "../apps/worker/src/traffic-quota-mail";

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

it("claims due mail in the same transaction as durable dispatch and schedules only bounded retries", async () => {
  const repository = {
    findOne: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(mail),
    findOneBy: vi.fn().mockResolvedValue(mail),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    delete: vi.fn(),
  };
  const transaction = { getRepository: () => repository };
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
  await completeQuotaMail(manager, { ...mail, attempt: 6 }, "transient", now);
  expect(repository.update).toHaveBeenLastCalledWith(current, {
    state: "failed",
    updatedAt: now,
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
    state: expect.objectContaining({ value: ["sent", "failed", "skipped"] }),
    updatedAt: expect.objectContaining({
      value: new Date("2026-02-28T00:00:00Z"),
    }),
  });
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
  expect(send).toHaveBeenCalledWith({
    to: "recipient@example.test",
    subject: "Codomain: Hesap trafik havuzu %100 eşiğine ulaştı",
    text: expect.stringContaining("120 / 100"),
    messageId: "<message@codomain.invalid>",
  });
  lookup.mockResolvedValueOnce(null);
  expect(await submitTrafficQuotaMail(manager, mail, send)).toBe("skipped");
  expect(send).toHaveBeenCalledOnce();
});
