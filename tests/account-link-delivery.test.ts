import { expect, it, vi } from "vitest";
import { deliverAccountLink } from "../apps/worker/src/account-link-mail";
import { AccountLinkDeliveries } from "../modules/identity/src/infrastructure/account-link-deliveries";
import {
  accountLink,
  accountLinkDelivery,
  passwordAccount,
} from "../modules/identity/src/infrastructure/account-schema";
import { PostgresPasswordAccounts } from "../modules/identity/src/infrastructure/postgres-password-accounts";
import { PasswordAccounts1765756801000 } from "../modules/identity/src/infrastructure/migrations/1765756801000-password-accounts";

const now = new Date("2026-12-15T12:00:00Z");
const expiry = new Date("2026-12-15T12:15:00Z");
const profile = {
  id: "customer",
  email: "customer@example.test",
  passwordHash: "password-hash",
  policies: { terms: "terms-v1", privacy: "privacy-v1" },
  language: "tr" as const,
  acceptedAt: now,
};
const verification = {
  purpose: "verify-email" as const,
  digest: "verification-digest",
  secret: "verification-secret",
  issuedAt: now,
  expiresAt: expiry,
};

function fixture() {
  const accounts = {
    findOne: vi.fn().mockResolvedValue(profile),
    findOneBy: vi.fn().mockResolvedValue(profile),
    findOneOrFail: vi.fn().mockResolvedValue(profile),
    insert: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue(undefined),
    increment: vi.fn().mockResolvedValue(undefined),
  };
  const links = {
    findOneBy: vi.fn().mockResolvedValue({
      accountId: profile.id,
      digest: verification.digest,
      expiresAt: expiry,
      consumedAt: null,
    }),
    upsert: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue(undefined),
  };
  const messages = {
    existsBy: vi.fn().mockResolvedValue(true),
    findOneBy: vi.fn().mockResolvedValue({
      accountId: profile.id,
      purpose: verification.purpose,
      digest: verification.digest,
      sealedToken: "sealed",
    }),
    insert: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const repositories = new Map<object, object>([
    [passwordAccount, accounts],
    [accountLink, links],
    [accountLinkDelivery, messages],
  ]);
  const manager = {
    getRepository(entity: object) {
      const repository = repositories.get(entity);
      if (!repository) throw new Error("Unexpected persistence boundary.");
      return repository;
    },
  };
  const database = {
    ...manager,
    transaction: vi.fn((work: (tx: typeof manager) => Promise<unknown>) =>
      work(manager),
    ),
  } as unknown as ConstructorParameters<typeof PostgresPasswordAccounts>[0];
  const insertIntent = vi.fn().mockResolvedValue(undefined);
  const open = vi.fn().mockReturnValue(verification.secret);
  const store = new PostgresPasswordAccounts(
    database,
    () => "sealed",
    insertIntent,
  );
  return {
    accounts,
    links,
    messages,
    manager,
    insertIntent,
    open,
    store,
    deliveries: new AccountLinkDeliveries(database, open),
  };
}

it("records the current policies and seals the delivery intent inside the registration transaction", async () => {
  const { store, accounts, links, messages, insertIntent, manager } = fixture();
  expect(await store.register(profile, verification)).toBe(true);
  expect(accounts.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      email: profile.email,
      termsVersion: profile.policies.terms,
      privacyVersion: profile.policies.privacy,
      verifiedAt: null,
      sessionVersion: 0,
    }),
  );
  expect(messages.insert).toHaveBeenCalledWith(
    expect.objectContaining({ sealedToken: "sealed" }),
  );
  expect(messages.insert.mock.calls[0]?.[0]).not.toHaveProperty("secret");
  expect(insertIntent).toHaveBeenCalledWith(
    manager,
    messages.insert.mock.calls[0]?.[0].id,
    now,
  );
  accounts.findOne
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...profile, verifiedAt: now });
  await store.replaceLink(profile.email, verification);
  await store.replaceLink(profile.email, verification);
  expect(links.upsert).toHaveBeenCalledTimes(1);
  await store.replaceLink(profile.email, verification);
  expect(links.upsert).toHaveBeenCalledTimes(2);
});

it("checks the link again under lock and changes the password and session version in the same transaction", async () => {
  const { store, accounts, links } = fixture();
  const active = {
    accountId: profile.id,
    digest: verification.digest,
    expiresAt: expiry,
    consumedAt: null,
  };
  links.findOneBy
    .mockResolvedValueOnce(active)
    .mockResolvedValueOnce({ ...active, digest: "replacement" });
  expect(await store.verifyEmail(verification.digest, () => now)).toBe(false);
  expect(await store.verifyEmail(verification.digest, () => expiry)).toBe(
    false,
  );
  links.findOneBy.mockResolvedValueOnce(null);
  expect(await store.verifyEmail(verification.digest, () => now)).toBe(false);
  expect(accounts.update).not.toHaveBeenCalled();
  expect(await store.verifyEmail(verification.digest, () => now)).toBe(true);
  expect(accounts.update).toHaveBeenCalledWith(
    { id: profile.id },
    { verifiedAt: now },
  );
  expect(
    await store.resetPassword(
      verification.digest,
      "replacement-hash",
      () => now,
    ),
  ).toBe(profile.id);
  expect(accounts.update).toHaveBeenCalledWith(
    { id: profile.id },
    { passwordHash: "replacement-hash", passwordRenewalRequired: false },
  );
  expect(accounts.increment).toHaveBeenCalledWith(
    { id: profile.id },
    "sessionVersion",
    1,
  );
  expect(links.update).toHaveBeenCalledWith(
    { accountId: profile.id, purpose: "reset-password" },
    { consumedAt: now },
  );
  expect(await store.findById(profile.id)).toEqual(profile);
  expect(await store.findByEmail(profile.email)).toEqual(profile);
});

it("avoids sending expired or superseded mail and never assumes a timed-out send can be replayed", async () => {
  const { deliveries, messages, links, open } = fixture();
  const operations = {
    claim: vi.fn().mockResolvedValue(true),
    finish: vi.fn().mockResolvedValue(true),
  };
  const send = vi.fn().mockResolvedValue(undefined);
  const origin = "https://panel.example.test";
  const deliver = (clock = now) =>
    deliverAccountLink(
      "message",
      operations,
      deliveries,
      send,
      origin,
      () => clock,
    );
  messages.existsBy.mockResolvedValueOnce(false);
  expect(await deliver()).toBe("skipped");
  expect(operations.claim).not.toHaveBeenCalled();
  expect(await deliver(expiry)).toBe("succeeded");
  links.findOneBy.mockResolvedValueOnce(null);
  expect(await deliver()).toBe("succeeded");
  expect(open).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  expect(messages.delete).toHaveBeenCalledTimes(2);
  expect(await deliver()).toBe("succeeded");
  expect(send).toHaveBeenCalledWith(
    {
      to: profile.email,
      subject: "Codomain e-posta adresinizi doğrulayın",
      text: expect.stringContaining(
        `${origin}/account#action=verify-email&token=${verification.secret}`,
      ),
      html: expect.stringContaining(
        `${origin}/account#action=verify-email&amp;token=${verification.secret}`,
      ),
    },
    { accountId: profile.id, language: "tr", template: "verify-email" },
  );
  send.mockRejectedValueOnce(new Error("Lost SMTP acknowledgement"));
  await expect(deliver()).rejects.toThrow("Lost SMTP acknowledgement");
  expect(operations.finish).toHaveBeenLastCalledWith("message", "uncertain");
  expect(messages.delete).toHaveBeenCalledTimes(3);
});

it("reverts only the password identity tables in dependency order", async () => {
  const migration = new PasswordAccounts1765756801000();
  const createTable = vi.fn().mockResolvedValue(undefined);
  const dropTable = vi.fn().mockResolvedValue(undefined);
  const count = vi.fn().mockResolvedValueOnce(1).mockResolvedValue(0);
  const runner = {
    createTable,
    dropTable,
    manager: { getRepository: () => ({ count }) },
  } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(runner);
  await expect(migration.down(runner)).rejects.toThrow("Refusing to drop");
  expect(dropTable).not.toHaveBeenCalled();
  await migration.down(runner);
  expect(createTable.mock.calls.map(([table]) => table.name)).toEqual([
    "identity_account",
    "identity_link",
    "identity_link_delivery",
  ]);
  expect(dropTable.mock.calls.map(([table]) => table)).toEqual([
    "identity_link_delivery",
    "identity_link",
    "identity_account",
  ]);
});
