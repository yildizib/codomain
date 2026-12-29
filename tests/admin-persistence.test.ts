import { expect, it, vi } from "vitest";
import { PostgresAdminAccess } from "../modules/identity/src/infrastructure/postgres-admin-access";
import { PostgresAdminManagement } from "../modules/identity/src/infrastructure/postgres-admin-management";
import { AdminLifecycle1765756806860 } from "../modules/identity/src/infrastructure/migrations/1765756806860-admin-lifecycle";
import { AdminAuditDetails1765756806870 } from "../modules/operations/src/infrastructure/migrations/1765756806870-admin-audit-details";
import { PostgresAdminBootstrap } from "../modules/identity/src/infrastructure/postgres-admin-bootstrap";
import {
  adminSessionDigest,
  RedisAdminSessions,
} from "../modules/identity/src/infrastructure/redis-admin-sessions";
import {
  activateSmtpForSetup,
  PostgresSmtpSettings,
  smtpSettings,
} from "../modules/communications/src/infrastructure/smtp-settings-store";
import {
  adminAudit,
  findAdminAudit,
  pruneAdminAudit,
  recordAdminAudit,
} from "../modules/operations/src/infrastructure/admin-audit";
import {
  adminAccount,
  adminLoginChallenge,
  adminRecoveryCode,
  adminSetup,
} from "../modules/identity/src/infrastructure/admin-schema";
import { beginLoginOtp } from "../modules/identity/src/domain/login-otp";

const admin = {
  id: "41aa1890-79c5-4dae-a3b3-64f3fc2d1f94",
  email: "operator@example.test",
  language: "en",
  passwordHash: "password-hash",
  sessionVersion: 0,
  verifiedAt: new Date(),
};
const activeSmtp = "encrypted-active";

it("preserves administrator access state and retained audit details across rollback attempts", async () => {
  const lifecycle = new AdminLifecycle1765756806860();
  const details = new AdminAuditDetails1765756806870();
  const active = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
  const recorded = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
  const runner = {
    manager: {
      getRepository: (entity: unknown) => ({
        existsBy: entity === adminAudit ? recorded : active,
      }),
    },
    addColumn: vi.fn(),
    addColumns: vi.fn(),
    changeColumn: vi.fn(),
    dropColumn: vi.fn(),
    dropColumns: vi.fn(),
  } as unknown as Parameters<typeof lifecycle.up>[0];
  await lifecycle.up(runner);
  await details.up(runner);
  expect(runner.addColumns).toHaveBeenCalledWith(
    "identity_admin_account",
    expect.arrayContaining([
      expect.objectContaining({ name: "session_version", default: 0 }),
    ]),
  );
  await expect(lifecycle.down(runner)).rejects.toThrow(
    "administrator access state",
  );
  await expect(details.down(runner)).rejects.toThrow("retained audit details");
  await lifecycle.down(runner);
  await details.down(runner);
  expect(runner.dropColumn).toHaveBeenCalledWith(
    "operations_admin_audit",
    "details",
  );
});

function fixture() {
  const setup = {
    findOneOrFail: vi.fn(),
    findOneByOrFail: vi.fn(),
    update: vi.fn(),
  };
  const account = {
    findOne: vi.fn(),
    findOneBy: vi.fn(),
    findOneByOrFail: vi.fn(),
    insert: vi.fn(),
    countBy: vi.fn(),
    find: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const recovery = { insert: vi.fn(), delete: vi.fn() };
  const audit = { insert: vi.fn(), delete: vi.fn() };
  const smtp = {
    findOneOrFail: vi.fn(),
    findOneByOrFail: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const login = {
    findOneBy: vi.fn(),
    insert: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const repositories = new Map<unknown, unknown>([
    [adminSetup, setup],
    [adminAccount, account],
    [adminRecoveryCode, recovery],
    [adminAudit, audit],
    [smtpSettings, smtp],
    [adminLoginChallenge, login],
  ]);
  const manager = {
    getRepository: (entity: unknown) => repositories.get(entity),
  };
  const database = {
    ...manager,
    async transaction(work: (manager: unknown) => Promise<unknown>) {
      return work(manager);
    },
  } as unknown as ConstructorParameters<typeof PostgresAdminAccess>[0];
  return { database, setup, account, recovery, audit, login, smtp };
}

it("limits the bootstrap grant to draft changes and activates SMTP only with an administrator and recovery digests", async () => {
  const f = fixture();
  const store = new PostgresAdminBootstrap(
    f.database,
    recordAdminAudit,
    activateSmtpForSetup,
  );
  const now = 1_000_000;
  const clock = () => now;
  const current = {
    id: 1,
    expiresAt: new Date(now + 1000),
    tokenDigest: null,
    grantDigest: "grant",
    completed: false,
    draft: null,
  };
  f.setup.findOneByOrFail.mockResolvedValue(current);
  f.setup.findOneOrFail.mockResolvedValue(current);
  expect(await store.update(() => undefined, "bootstrap.issued")).toBe(false);
  expect(f.audit.insert).toHaveBeenLastCalledWith(
    expect.objectContaining({ outcome: "denied" }),
  );
  expect(
    await store.update((state) => ({ ...state }), "bootstrap.claimed"),
  ).toBe(true);
  expect(f.setup.update).toHaveBeenCalledWith(
    1,
    expect.objectContaining({ draft: null }),
  );
  expect(await store.canPrepare("outside", now)).toBe(false);
  expect(await store.canPrepare("grant", now)).toBe(true);
  const draft = {
    ...admin,
    language: "en",
    smtpEnvelope: activeSmtp,
    codeDigest: "otp-hash",
    otp: beginLoginOtp(now),
  } as const;
  expect(await store.stage("outside", draft, clock)).toBe(false);
  expect(await store.stage("grant", draft, clock)).toBe(true);
  expect(
    await store.finish("grant", clock, () => ({
      status: "verified",
      recoveryDigests: [],
    })),
  ).toBe(false);

  f.setup.findOneOrFail.mockResolvedValue({ ...current, draft });
  expect(
    await store.finish("grant", clock, () => ({ status: "unavailable" })),
  ).toBe(false);
  expect(await store.finish("grant", clock, () => ({ status: "ended" }))).toBe(
    false,
  );
  expect(
    await store.finish("grant", clock, () => ({
      status: "rejected",
      otp: { ...draft.otp, failures: 1 },
    })),
  ).toBe(false);
  expect(f.setup.update).toHaveBeenLastCalledWith(1, {
    draft: { ...draft, otp: { ...draft.otp, failures: 1 } },
  });
  expect(f.account.insert).not.toHaveBeenCalled();
  const digests = ["first-digest", "second-digest"];
  expect(
    await store.finish("grant", clock, () => ({
      status: "verified",
      recoveryDigests: digests,
    })),
  ).toBe(true);
  expect(f.account.insert).toHaveBeenCalledWith(
    expect.objectContaining({ email: admin.email, verifiedAt: new Date(now) }),
  );
  const accountId = f.account.insert.mock.calls[0]?.[0].id;
  expect(f.recovery.insert).toHaveBeenCalledWith(
    digests.map((digest) => ({ digest, adminId: accountId })),
  );
  expect(f.setup.update).toHaveBeenLastCalledWith(
    1,
    expect.objectContaining({
      completed: true,
      customerAccessOpen: true,
      grantDigest: null,
      draft: null,
    }),
  );
  expect(f.smtp.update).toHaveBeenCalledExactlyOnceWith(1, {
    envelope: activeSmtp,
  });
  expect(f.audit.insert).toHaveBeenLastCalledWith(
    expect.objectContaining({ actor: accountId, action: "setup.completed" }),
  );
});

it("protects the last verified administrator and invalidates the disabled account generation", async () => {
  const f = fixture();
  const passwordSecurity = {
    hashPassword: vi.fn().mockResolvedValue("digest"),
  };
  const management = new PostgresAdminManagement(
    f.database,
    recordAdminAudit,
    passwordSecurity,
  );
  const actor = { adminId: admin.id, version: 0 };
  const target = {
    ...admin,
    id: crypto.randomUUID(),
    disabledAt: null,
    sessionVersion: 4,
  };
  f.account.findOne.mockResolvedValueOnce(undefined);
  expect(await management.list(actor)).toBeUndefined();
  f.account.findOne.mockResolvedValue(admin);
  f.account.find.mockResolvedValue([]);
  expect(await management.list(actor)).toEqual([]);
  expect(f.account.find).toHaveBeenCalledWith(
    expect.objectContaining({
      select: {
        id: true,
        email: true,
        language: true,
        verifiedAt: true,
        disabledAt: true,
      },
    }),
  );
  expect(
    await management.create(actor, {
      email: "invalid",
      language: "en",
      password: "Weak",
    }),
  ).toBe("invalid");
  expect(passwordSecurity.hashPassword).not.toHaveBeenCalled();

  f.account.findOne.mockResolvedValueOnce(admin).mockResolvedValueOnce(target);
  f.account.countBy.mockResolvedValueOnce(1);
  expect(await management.change(actor, target.id, "delete")).toBe(
    "last-active",
  );
  expect(f.account.delete).not.toHaveBeenCalled();

  f.account.findOne.mockResolvedValueOnce(admin).mockResolvedValueOnce(target);
  f.account.countBy.mockResolvedValueOnce(2);
  expect(await management.change(actor, target.id, "disable")).toBe("changed");
  expect(f.account.update).toHaveBeenCalledWith(target.id, {
    disabledAt: expect.any(Date),
    sessionVersion: 5,
  });
  expect(f.audit.insert).toHaveBeenLastCalledWith(
    expect.objectContaining({
      actor: admin.id,
      action: "administrator.disable",
      outcome: "succeeded",
      details: { adminId: target.id, previous: "active", next: "disabled" },
    }),
  );
  f.account.findOne.mockResolvedValueOnce(admin).mockResolvedValueOnce({
    ...target,
    disabledAt: new Date(),
    sessionVersion: 5,
  });
  expect(await management.change(actor, target.id, "enable")).toBe("changed");
  expect(f.account.update).toHaveBeenLastCalledWith(target.id, {
    disabledAt: null,
    sessionVersion: 6,
  });
});

it("preserves OTP failures on resend, consumes challenges and recovery codes, and audits SMTP replacement", async () => {
  const f = fixture();
  const store = new PostgresAdminAccess(f.database, recordAdminAudit);
  const challenge = {
    digest: "pending",
    adminId: admin.id,
    adminVersion: 0,
    codeDigest: "old-code",
    otp: { ...beginLoginOtp(Date.now() - 10), failures: 2 },
  };
  f.account.findOneBy.mockResolvedValue(admin);
  f.account.findOne.mockResolvedValue(admin);
  f.account.findOneByOrFail.mockResolvedValue(admin);
  expect(await store.findAdmin(admin.email)).toEqual(admin);
  await store.createChallenge(challenge);
  expect(f.login.insert).toHaveBeenCalledWith({
    ...challenge,
    expiresAt: new Date(challenge.otp.codeExpiresAt),
  });
  f.login.findOne.mockResolvedValue(challenge);
  f.login.findOneBy.mockResolvedValue(challenge);
  expect(await store.resendChallenge("pending", "new-code")).toMatchObject({
    status: "rate-limited",
  });
  expect(
    await store.verifyChallenge("pending", () => false, []),
  ).toBeUndefined();
  expect(f.login.update).toHaveBeenLastCalledWith("pending", {
    otp: { ...challenge.otp, failures: 3 },
  });
  f.login.findOne.mockResolvedValue({
    ...challenge,
    otp: { ...challenge.otp, resendAt: 0 },
  });
  expect(await store.resendChallenge("pending", "new-code")).toEqual({
    status: "ready",
    admin,
  });
  expect(f.login.update).toHaveBeenLastCalledWith(
    "pending",
    expect.objectContaining({
      codeDigest: "new-code",
      otp: expect.objectContaining({ failures: 2, resends: 1 }),
    }),
  );
  expect(await store.verifyChallenge("pending", () => true, [])).toEqual({
    adminId: admin.id,
    version: 0,
    newlyVerified: false,
  });
  expect(f.login.delete).toHaveBeenLastCalledWith("pending");
  f.login.findOne.mockResolvedValue(null);
  expect(await store.resendChallenge("pending", "x")).toEqual({
    status: "denied",
  });
  expect(
    await store.verifyChallenge("pending", () => true, []),
  ).toBeUndefined();

  f.recovery.delete
    .mockResolvedValueOnce({ affected: 1 })
    .mockResolvedValue({ affected: 0 });
  expect(await store.useRecoveryCode(admin.id, 0, "recovery-digest")).toBe(
    true,
  );
  expect(await store.useRecoveryCode(admin.id, 0, "recovery-digest")).toBe(
    false,
  );
  expect(f.recovery.delete).toHaveBeenCalledWith({
    digest: "recovery-digest",
    adminId: admin.id,
  });
  expect(f.audit.insert).toHaveBeenLastCalledWith(
    expect.objectContaining({ actor: admin.id, outcome: "denied" }),
  );

  f.setup.findOneOrFail.mockResolvedValue({ customerAccessOpen: true });
  expect(await store.customerAccessOpen()).toBe(true);
  const settingsStore = new PostgresSmtpSettings(f.database);
  f.smtp.findOneByOrFail.mockResolvedValue({ envelope: activeSmtp });
  f.smtp.findOneOrFail.mockResolvedValue({ envelope: activeSmtp });
  expect(await settingsStore.active()).toBe(activeSmtp);
  const auditRepair: Parameters<typeof settingsStore.repair>[2] = (
    manager,
    outcome,
  ) =>
    recordAdminAudit(manager, {
      actor: "host-cli",
      action: "smtp.restore-local",
      outcome,
      occurredAt: new Date(),
    });
  expect(await settingsStore.repair("previous", "new", auditRepair)).toBe(
    false,
  );
  expect(await settingsStore.repair(activeSmtp, undefined, auditRepair)).toBe(
    false,
  );
  expect(
    await settingsStore.repair(
      activeSmtp,
      "denied",
      auditRepair,
      async () => false,
    ),
  ).toBe(false);
  expect(f.audit.insert).toHaveBeenLastCalledWith(
    expect.objectContaining({ outcome: "denied" }),
  );
  expect(f.smtp.update).not.toHaveBeenCalled();
  expect(
    await settingsStore.repair(activeSmtp, "replacement", auditRepair),
  ).toBe(true);
  expect(f.smtp.update).toHaveBeenCalledWith(1, {
    envelope: "replacement",
  });
  expect(f.audit.insert).toHaveBeenLastCalledWith(
    expect.objectContaining({
      actor: "host-cli",
      action: "smtp.restore-local",
      outcome: "succeeded",
    }),
  );
  const retentionDate = new Date("2026-12-15T12:00:00.000Z");
  await store.pruneExpired(retentionDate);
  await pruneAdminAudit(f.database, retentionDate);
  expect(f.audit.delete).toHaveBeenCalledWith({
    occurredAt: expect.objectContaining({
      value: new Date("2024-12-15T12:00:00.000Z"),
    }),
  });
  expect(f.setup.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 1, completed: false }),
    { tokenDigest: null, grantDigest: null, draft: null },
  );
});

it("uses an independent Redis key and absolute expiry for admin sessions", async () => {
  const redis = {
    set: vi.fn().mockResolvedValueOnce("OK").mockResolvedValue(null),
    get: vi.fn().mockResolvedValueOnce(admin.id).mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(1),
  };
  const sessions = new RedisAdminSessions(
    redis as unknown as ConstructorParameters<typeof RedisAdminSessions>[0],
  );
  const token = await sessions.issue({ adminId: admin.id, version: 3 });
  expect(redis.set).toHaveBeenCalledWith(
    expect.stringMatching(/^identity:admin-session:[a-f0-9]{64}$/),
    `${admin.id}:3`,
    "EX",
    86_400,
    "NX",
  );
  const key = redis.set.mock.calls[0]?.[0];
  expect(key).not.toContain(token);
  expect(await sessions.read("invalid")).toBeUndefined();
  expect(await sessions.read(token)).toEqual({ adminId: admin.id, version: 0 });
  expect(redis.get).toHaveBeenCalledWith(key);
  redis.get.mockResolvedValueOnce(`${admin.id}:3`);
  expect(await sessions.readByDigest(adminSessionDigest(token))).toEqual({
    adminId: admin.id,
    version: 3,
  });
  expect(redis.get).toHaveBeenLastCalledWith(key);
  expect(await sessions.readByDigest(token)).toBeUndefined();
  await sessions.revoke(token);
  await sessions.revoke("invalid");
  expect(redis.del).toHaveBeenCalledExactlyOnceWith(key);
  expect(await sessions.read(token)).toBeUndefined();
  await expect(
    sessions.issue({ adminId: admin.id, version: 3 }),
  ).rejects.toThrow("Unable to issue");
});

it("reads one audit record only for the administrator who owns it", async () => {
  const findOneBy = vi.fn().mockResolvedValue(null);
  const manager = {
    getRepository: () => ({ findOneBy }),
  } as unknown as Parameters<typeof findAdminAudit>[0];
  expect(await findAdminAudit(manager, "event", admin.id)).toBeNull();
  expect(findOneBy).toHaveBeenCalledExactlyOnceWith({
    id: "event",
    actor: admin.id,
  });
});
