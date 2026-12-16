import { expect, it, vi } from "vitest";
import {
  changeMailDeliveryPolicy,
  resendQuotaMail,
} from "../apps/api/src/admin-mail-delivery";

it("authorizes before changing mail policy and audits each unique resend decision without recording addresses", async () => {
  const accountId = crypto.randomUUID();
  const adminId = crypto.randomUUID();
  const queuedId = crypto.randomUUID();
  const deniedId = crypto.randomUUID();
  const record = {
    id: queuedId,
    accountId,
    createdAt: new Date(),
    quota: {
      resource: "traffic",
      scope: "pool",
      siteId: null as string | null,
      threshold: 100,
      usedBytes: "1000",
      limitBytes: "1000",
    },
  };
  const administrator = vi.fn().mockResolvedValue({ id: adminId });
  const upsert = vi.fn();
  const audit = vi.fn();
  const insert = vi.fn();
  const update = vi.fn();
  const preference = vi.fn().mockResolvedValue(null);
  const verified = vi.fn().mockResolvedValue(true);
  const month = vi.fn().mockResolvedValue({
    confirmedBytes: "1200",
    topUpBytes: "0",
  });
  const trafficPolicy = vi
    .fn()
    .mockResolvedValue({ model: "pool", poolLimit: "1000" });
  const repositories = {
    AdminAccount: { findOne: administrator },
    AdminAudit: { insert: audit },
    MailDeliveryPolicy: { upsert },
    QuotaNotificationMail: {
      findOne: vi
        .fn()
        .mockImplementation(({ where }) =>
          where.id === queuedId ? record : null,
        ),
      insert,
      update,
    },
    PasswordAccount: { existsBy: verified },
    Site: { findOneBy: vi.fn().mockResolvedValue(null) },
    CustomerNotificationPreference: { findOneBy: preference },
    TrafficPolicy: { findOne: trafficPolicy },
    TrafficMonth: { findOneBy: month },
  };
  const manager = {
    getRepository: ({
      options,
    }: {
      options: { name: keyof typeof repositories };
    }) => repositories[options.name],
  };
  const database = {
    transaction: async (run: (transaction: typeof manager) => unknown) =>
      run(manager),
  } as unknown as Parameters<typeof resendQuotaMail>[0];
  const actor = { adminId, version: 0 };
  const settings = { retryMinutes: [], retentionMonths: 6 };
  administrator.mockResolvedValueOnce(null);
  expect(await changeMailDeliveryPolicy(database, actor, settings)).toBe(false);
  expect(upsert).not.toHaveBeenCalled();
  expect(await changeMailDeliveryPolicy(database, actor, settings)).toBe(true);
  expect(upsert).toHaveBeenCalledWith({ id: 1, settings }, ["id"]);
  expect(audit).toHaveBeenLastCalledWith(
    expect.objectContaining({
      actor: adminId,
      action: "mail.delivery-policy",
      outcome: "succeeded",
    }),
  );

  administrator.mockResolvedValueOnce(null);
  expect(await resendQuotaMail(database, actor, [queuedId])).toBeUndefined();
  verified.mockResolvedValueOnce(false);
  expect(await resendQuotaMail(database, actor, [queuedId])).toEqual({
    queued: [],
  });
  record.quota.threshold = 80;
  preference.mockResolvedValueOnce({ enabled: false });
  expect(await resendQuotaMail(database, actor, [queuedId])).toEqual({
    queued: [],
  });
  record.quota.threshold = 100;
  record.quota.siteId = crypto.randomUUID();
  expect(await resendQuotaMail(database, actor, [queuedId])).toEqual({
    queued: [],
  });
  record.quota.siteId = null;
  month.mockResolvedValueOnce(null);
  expect(await resendQuotaMail(database, actor, [queuedId])).toEqual({
    queued: [],
  });
  trafficPolicy
    .mockResolvedValueOnce({ model: "independent" })
    .mockResolvedValueOnce({ model: "independent" });
  expect(await resendQuotaMail(database, actor, [queuedId])).toEqual({
    queued: [],
  });
  expect(insert).not.toHaveBeenCalled();
  await expect(
    resendQuotaMail(database, actor, [queuedId, deniedId, queuedId]),
  ).resolves.toEqual({ queued: [queuedId] });
  expect(insert).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      accountId,
      quota: expect.objectContaining({ usedBytes: "1200" }),
    }),
  );
  expect(update).toHaveBeenCalledExactlyOnceWith(
    queuedId,
    expect.objectContaining({ state: "resent" }),
  );
  expect(
    audit.mock.calls.slice(1).map(([entry]) => ({
      actor: entry.actor,
      outcome: entry.outcome,
      details: entry.details,
    })),
  ).toEqual(
    expect.arrayContaining([
      { actor: adminId, outcome: "succeeded", details: { mailId: queuedId } },
      { actor: adminId, outcome: "denied", details: { mailId: deniedId } },
    ]),
  );
});
