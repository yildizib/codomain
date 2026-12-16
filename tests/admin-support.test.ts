import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { PostgresAdminSupport } from "../modules/identity/src/infrastructure/postgres-admin-support";
import type { AdminSupportGrant } from "../modules/identity/src/infrastructure/admin-support-schema";
import { AdminSupport1765756806880 } from "../modules/identity/src/infrastructure/migrations/1765756806880-admin-support";
import { loginOtpSecurity } from "../modules/identity/src/infrastructure/login-otp-security";

it("binds support to a fresh one-use code, actor generation, session and immutable account", async () => {
  const actor = {
    adminId: randomUUID(),
    version: 2,
    token: "operator-current",
  };
  const alternate = { ...actor, token: "operator-other-session" };
  const accountId = randomUUID();
  const email = "owner@example.test";
  const reason = "Inspect customer files";
  let clock = Date.parse("2026-12-16T12:00:00Z");
  const now = () => new Date(clock);
  let grant: AdminSupportGrant | undefined;
  let active = true;
  let eligible = true;
  const grantRepository = {
    findOne: vi.fn(async () => grant),
    findOneBy: vi.fn(async () => grant),
    find: vi.fn(async () => (grant ? [grant] : [])),
    upsert: vi.fn(async (value: AdminSupportGrant) => {
      grant = { ...value };
    }),
    update: vi.fn(
      async (_actor: string, values: Partial<AdminSupportGrant>) => {
        if (!grant) throw new Error("Missing support fixture.");
        grant = { ...grant, ...values };
      },
    ),
    delete: vi.fn(async () => {
      grant = undefined;
    }),
  };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) => {
      if (options.name === "AdminSupportGrant") return grantRepository;
      if (options.name === "AdminAccount")
        return {
          findOne: vi.fn(async () =>
            active ? { email: "operator@example.test", language: "en" } : null,
          ),
        };
      return {
        findOne: vi.fn(async () =>
          eligible ? { id: accountId, deletionDueAt: null } : null,
        ),
      };
    },
  };
  const database = {
    ...manager,
    transaction: async (apply: (manager: unknown) => unknown) => apply(manager),
  } as unknown as ConstructorParameters<typeof PostgresAdminSupport>[0];
  const audit = vi.fn();
  const notify = vi.fn();
  const send = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const otp = {
    ...loginOtpSecurity(Buffer.alloc(32, 7)),
    newCode: () => "123456",
  };
  const support = new PostgresAdminSupport(
    database,
    otp,
    audit,
    send,
    notify,
    30,
    now,
  );
  const inspect = vi.fn(async (_manager, account: string) => ({
    owner: account,
  }));
  expect(await support.begin(actor, { email: "bad", reason })).toEqual({
    status: "missing",
  });
  active = false;
  expect(await support.begin(actor, { email, reason })).toEqual({
    status: "denied",
  });
  expect(await support.use(actor, inspect)).toBeUndefined();
  active = true;
  eligible = false;
  expect(await support.begin(actor, { email, reason })).toEqual({
    status: "missing",
  });
  eligible = true;
  expect(await support.begin(actor, { email, reason })).toEqual({
    status: "mail-unavailable",
  });
  expect(grant).toBeUndefined();

  const began = await support.begin(actor, { email, reason });
  expect(began.status).toBe("sent");
  if (began.status !== "sent") throw new Error("Expected a support challenge.");
  expect(grant).toMatchObject({
    accountId,
    adminVersion: actor.version,
    reason,
    startedAt: null,
  });
  expect(JSON.stringify(grant)).not.toContain(actor.token);
  expect(await support.begin(alternate, { email, reason })).toEqual({
    status: "cooldown",
    retryAt: began.expiresAt,
  });
  expect(
    await support.confirm(alternate, began.challengeId, "123456"),
  ).toBeUndefined();
  expect(
    await support.confirm(actor, began.challengeId, "000000"),
  ).toBeUndefined();
  expect(audit).toHaveBeenLastCalledWith(
    manager,
    expect.objectContaining({
      actor: actor.adminId,
      action: "support.challenge",
      outcome: "denied",
    }),
  );
  expect(await support.use(actor, inspect)).toBeUndefined();
  expect(inspect).not.toHaveBeenCalled();
  const expiresAt = new Date(clock + 30 * 60_000);
  expect(await support.confirm(actor, began.challengeId, "123456")).toEqual({
    expiresAt,
  });
  expect(grant).toMatchObject({ otp: null, codeDigest: null, expiresAt });
  expect(notify).toHaveBeenCalledExactlyOnceWith(manager, {
    accountId,
    challengeId: began.challengeId,
    startedAt: now(),
  });
  expect(audit).toHaveBeenLastCalledWith(
    manager,
    expect.objectContaining({
      actor: actor.adminId,
      action: "support.started",
      details: { accountId, reason },
    }),
  );
  expect(await support.begin(actor, { email, reason })).toEqual({
    status: "active",
  });
  expect(
    await support.confirm(actor, began.challengeId, "123456"),
  ).toBeUndefined();
  expect(await support.use(alternate, inspect)).toBeUndefined();
  expect(await support.use(actor, inspect)).toEqual({
    expiresAt,
    result: { owner: accountId },
  });
  await support.end(alternate);
  expect(grant).toBeDefined();
  await support.end(actor);
  expect(grant).toBeUndefined();
  expect(audit).toHaveBeenLastCalledWith(
    manager,
    expect.objectContaining({
      actor: actor.adminId,
      action: "support.ended",
      details: { accountId },
    }),
  );

  const second = await support.begin(actor, { email, reason });
  if (second.status !== "sent")
    throw new Error("Expected another support challenge.");
  await support.confirm(actor, second.challengeId, "123456");
  clock += 30 * 60_000;
  expect(await support.use(actor, inspect)).toBeUndefined();
  await PostgresAdminSupport.pruneExpired(database, audit, now());
  expect(grant).toBeUndefined();
  expect(audit).toHaveBeenLastCalledWith(
    manager,
    expect.objectContaining({
      actor: actor.adminId,
      action: "support.expired",
      occurredAt: now(),
      details: { accountId },
    }),
  );
});

it("preserves active support grants during a schema rollback", async () => {
  const migration = new AdminSupport1765756806880();
  const exists = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
  const runner = {
    manager: { getRepository: () => ({ exists }) },
    createTable: vi.fn(),
    dropTable: vi.fn(),
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  expect(runner.createTable).toHaveBeenCalledWith(
    expect.objectContaining({ name: "identity_admin_support_grant" }),
  );
  await expect(migration.down(runner)).rejects.toThrow(
    "existing administrator support grants",
  );
  await migration.down(runner);
  expect(runner.dropTable).toHaveBeenCalledWith("identity_admin_support_grant");
});
