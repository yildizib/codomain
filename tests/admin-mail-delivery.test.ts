import { expect, it, vi } from "vitest";
import {
  changeMailDeliveryPolicy,
  resendQuotaMail,
} from "../apps/api/src/admin-mail-delivery";
import { lockStorageCapacity } from "../modules/usage/src/infrastructure/storage-capacity";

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

it("resends storage warnings only while the same scope still reaches its effective limit threshold and email is enabled", async () => {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const otherSite = crypto.randomUUID();
  const adminId = crypto.randomUUID();
  const record = {
    id: crypto.randomUUID(),
    accountId,
    createdAt: new Date("2025-01-01T00:00:00Z"),
    quota: {
      resource: "storage",
      scope: "site",
      siteId: siteId as string | null,
      threshold: 80,
      usedBytes: "500",
      limitBytes: "100",
    },
  };
  const audit = vi.fn();
  const insert = vi.fn();
  const preference = vi.fn().mockResolvedValue({ enabled: true });
  const limit = vi
    .fn()
    .mockImplementation(({ scope }) =>
      scope === "account" ? { bytes: 200 } : { bytes: 100 },
    );
  const site = vi.fn().mockResolvedValue({ accountId });
  const retained = vi.fn().mockResolvedValue([
    { siteId, blobId: "shared" },
    { siteId, blobId: "shared" },
    { siteId: otherSite, blobId: "shared" },
    { siteId: otherSite, blobId: "other" },
  ]);
  const update = vi.fn();
  const repositories = {
    AdminAccount: { findOne: vi.fn().mockResolvedValue({ id: adminId }) },
    AdminAudit: { insert: audit },
    QuotaNotificationMail: {
      findOne: vi.fn().mockResolvedValue(record),
      insert,
      update,
    },
    PasswordAccount: { existsBy: vi.fn().mockResolvedValue(true) },
    Site: { findOneBy: site },
    HostnameClaim: {
      findOneBy: vi.fn().mockResolvedValue({ label: "fixture" }),
    },
    CustomerNotificationPreference: { findOneBy: preference },
    StorageLimit: { findOneBy: limit },
    FileReference: { findBy: retained },
    VerifiedBlob: {
      findBy: vi.fn().mockResolvedValue([
        { id: "shared", sha256: "a", size: 80 },
        { id: "other", sha256: "b", size: 90 },
      ]),
    },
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
  const resend = () =>
    resendQuotaMail(database, { adminId, version: 0 }, [record.id]);

  site.mockResolvedValueOnce({ accountId: crypto.randomUUID() });
  expect(await resend()).toEqual({ queued: [] });
  preference.mockResolvedValueOnce({ enabled: false });
  expect(await resend()).toEqual({ queued: [] });
  expect(retained).not.toHaveBeenCalled();
  limit.mockResolvedValueOnce({ bytes: 200 }).mockResolvedValueOnce(null);
  expect(await resend()).toEqual({ queued: [] });
  limit
    .mockResolvedValueOnce({ bytes: 200 })
    .mockResolvedValueOnce({ bytes: 110 });
  expect(await resend()).toEqual({ queued: [] });
  expect(insert).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
  expect(await resend()).toEqual({ queued: [record.id] });
  expect(insert).toHaveBeenLastCalledWith(
    expect.objectContaining({
      accountId,
      quota: { ...record.quota, usedBytes: "80", limitBytes: "100" },
    }),
  );
  record.quota.siteId = null;
  record.quota.scope = "pool";
  record.id = crypto.randomUUID();
  limit.mockResolvedValueOnce(null).mockResolvedValueOnce({ bytes: 210 });
  expect(await resend()).toEqual({ queued: [record.id] });
  expect(insert).toHaveBeenLastCalledWith(
    expect.objectContaining({
      accountId,
      quota: { ...record.quota, usedBytes: "170", limitBytes: "210" },
    }),
  );
  expect(retained).toHaveBeenLastCalledWith({ accountId });
  expect(audit.mock.calls.map(([entry]) => entry.outcome)).toEqual([
    "denied",
    "denied",
    "denied",
    "denied",
    "succeeded",
    "succeeded",
  ]);
  expect(audit).toHaveBeenLastCalledWith(
    expect.objectContaining({
      actor: adminId,
      action: "mail.quota.resend",
      details: { mailId: record.id },
    }),
  );
});

it("keeps the upload capacity lock ahead of effective limit reads", async () => {
  const accountId = crypto.randomUUID();
  const siteId = crypto.randomUUID();
  const lock = vi.fn().mockResolvedValue({ accountId });
  const upsert = vi.fn();
  const findLimit = vi.fn().mockImplementation(({ scope }) => {
    expect(lock).toHaveBeenCalledExactlyOnceWith({
      where: { accountId },
      lock: { mode: "pessimistic_write" },
    });
    return scope === "account"
      ? null
      : { bytes: scope === "platform" ? 300 : 120 };
  });
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "SiteCapacity"
        ? { upsert, findOneOrFail: lock }
        : { findOneBy: findLimit },
  } as unknown as Parameters<typeof lockStorageCapacity>[0];
  await expect(
    lockStorageCapacity(manager, accountId, siteId),
  ).resolves.toEqual({
    accountBytes: 300,
    siteBytes: 120,
  });
  expect(upsert).toHaveBeenCalledBefore(lock);
});
