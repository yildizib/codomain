import { expect, it, vi } from "vitest";
import { serializeAdminAction } from "../apps/api/src/admin-actions";
import {
  PostgresAdminActionChallenges,
  type AdminActionChallenge,
} from "../modules/identity/src/infrastructure/admin-action-challenge";
import { loginOtpSecurity } from "../modules/identity/src/infrastructure/login-otp-security";
import { passwordIdentitySecurity } from "../modules/identity/src/infrastructure/password-crypto";

it("requires fresh password and email proof for the same administrator session and exact target, then consumes it once", async () => {
  const password = "Fixture123!";
  const admin = {
    id: crypto.randomUUID(),
    email: "admin@example.test",
    language: "en" as const,
    verifiedAt: new Date(),
    disabledAt: null,
    passwordHash: await passwordIdentitySecurity.hashPassword(password),
  };
  const session = { adminId: admin.id, version: 0, token: "first-session" };
  const command = {
    kind: "site-deletion" as const,
    action: "schedule" as const,
    accountId: crypto.randomUUID(),
    siteId: crypto.randomUUID(),
    reason: "Verify scoped deletion",
  };
  const intent = serializeAdminAction(command);
  let pending: AdminActionChallenge | undefined;
  let now = Date.now();
  const active = {
    findOneBy: vi.fn().mockResolvedValue(admin),
    findOne: vi.fn().mockResolvedValue(admin),
  };
  const challenges = {
    findOneBy: () => pending,
    findOne: ({ where }: { where: Partial<AdminActionChallenge> }) =>
      pending &&
      Object.entries(where).every(
        ([key, value]) =>
          pending?.[key as keyof AdminActionChallenge] === value,
      )
        ? pending
        : undefined,
    upsert: (challenge: AdminActionChallenge) => {
      pending = challenge;
    },
    update: (_id: string, change: Partial<AdminActionChallenge>) => {
      if (pending) pending = { ...pending, ...change };
    },
  };
  const repository = (schema: { options: { name: string } }) =>
    schema.options.name === "AdminAccount" ? active : challenges;
  const manager = { getRepository: repository };
  const database = {
    getRepository: repository,
    transaction: (apply: (value: typeof manager) => unknown) => apply(manager),
  } as unknown as ConstructorParameters<
    typeof PostgresAdminActionChallenges
  >[0];
  const attempts = {
    retryAfter: vi.fn().mockResolvedValue(0),
    failed: vi.fn().mockResolvedValue({ retryAfter: 0, accountFailures: 1 }),
  };
  const deliver = vi
    .fn<ConstructorParameters<typeof PostgresAdminActionChallenges>[3]>()
    .mockResolvedValue(true);
  const store = new PostgresAdminActionChallenges(
    database,
    attempts,
    loginOtpSecurity(Buffer.alloc(32, 5)),
    deliver,
    () => now,
  );
  const apply = vi.fn().mockResolvedValue("changed");
  expect(await store.begin(session, intent, "incorrect", "127.0.0.1")).toEqual({
    status: "denied",
  });
  expect(deliver).not.toHaveBeenCalled();
  const issued = await store.begin(session, intent, password, "127.0.0.1");
  expect(issued.status).toBe("sent");
  if (issued.status !== "sent") throw new Error("Expected email challenge.");
  const code = deliver.mock.calls[0]![1];
  const alternate = serializeAdminAction({
    ...command,
    siteId: crypto.randomUUID(),
  });
  expect(
    await store.confirm(session, alternate, issued.challengeId, code, apply),
  ).toBeUndefined();
  expect(
    await store.confirm(
      { ...session, token: "other-session" },
      intent,
      issued.challengeId,
      code,
      apply,
    ),
  ).toBeUndefined();
  const wrongCode = code === "000000" ? "111111" : "000000";
  expect(
    await store.confirm(session, intent, issued.challengeId, wrongCode, apply),
  ).toBeUndefined();
  expect(apply).not.toHaveBeenCalled();
  expect(
    await store.confirm(session, intent, issued.challengeId, code, apply),
  ).toBe("changed");
  expect(
    await store.confirm(session, intent, issued.challengeId, code, apply),
  ).toBeUndefined();
  expect(apply).toHaveBeenCalledExactlyOnceWith(manager);
  expect(
    await store.begin(session, intent, password, "127.0.0.1"),
  ).toMatchObject({ status: "rate-limited" });
  now += 61_000;
  const expiring = await store.begin(session, intent, password, "127.0.0.1");
  if (expiring.status !== "sent")
    throw new Error("Expected second email challenge.");
  now += 300_000;
  expect(
    await store.confirm(
      session,
      intent,
      expiring.challengeId,
      deliver.mock.calls[1]![1],
      apply,
    ),
  ).toBeUndefined();
  expect(apply).toHaveBeenCalledTimes(1);
});
