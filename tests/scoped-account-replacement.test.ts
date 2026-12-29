import { beforeEach, expect, it, vi } from "vitest";
import {
  readScopedNotificationPreferences,
  restoreNotificationPreferences,
} from "../modules/communications/src/infrastructure/customer-notification-preferences";
import {
  insertScopedRestoreAccount,
  readScopedRestoreAccount,
  replaceScopedRestoreAccount,
} from "../modules/identity/src/infrastructure/restore-account";
import { hasPermanentOwnerDeletion } from "../modules/operations/src/infrastructure/owner-deletion-ledger";

type Manager = Parameters<typeof readScopedRestoreAccount>[0];
const repository = {
  find: vi.fn(),
  findBy: vi.fn(),
  findOne: vi.fn(),
  existsBy: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
};
const manager = { getRepository: () => repository } as unknown as Manager;
const at = new Date("2026-01-01T00:00:00.000Z");
const archived = {
  id: "owner",
  email: "owner@example.test",
  language: "tr" as const,
  termsVersion: "1",
  privacyVersion: "1",
  acceptedAt: at,
  verifiedAt: at,
  sessionVersion: 4,
  deletionDueAt: null,
  deletionStartedAt: null,
  administratorDeletion: false,
  passwordRenewalRequired: false,
  suspendedAt: at,
  suspensionEndsAt: null,
  suspensionCleanupPending: false,
  loginOtpEnabled: true,
  onboardingStep: "publish" as const,
  onboardingStatus: "complete" as const,
};
beforeEach(() => {
  vi.resetAllMocks();
  repository.update.mockResolvedValue({ affected: 1 });
});

it("reads the account without its password hash", async () => {
  repository.findOne.mockResolvedValue(archived);
  await expect(readScopedRestoreAccount(manager, "owner")).resolves.toEqual(
    archived,
  );
  const { select } = repository.findOne.mock.calls[0]![0];
  expect(Object.keys(select).sort()).toEqual(Object.keys(archived).sort());
  expect(select).not.toHaveProperty("passwordHash");
});

it("restores only profile settings of an existing account", async () => {
  await replaceScopedRestoreAccount(manager, archived);
  expect(repository.update).toHaveBeenCalledExactlyOnceWith("owner", {
    language: "tr",
    onboardingStep: "publish",
    onboardingStatus: "complete",
  });
  repository.update.mockResolvedValue({ affected: 0 });
  await expect(replaceScopedRestoreAccount(manager, archived)).rejects.toThrow(
    "unavailable",
  );
});

it("returns an absent account with access closed and current restrictions", async () => {
  repository.existsBy.mockResolvedValue(false);
  await insertScopedRestoreAccount(manager, archived);
  expect(repository.insert).toHaveBeenCalledExactlyOnceWith({
    ...archived,
    passwordHash: null,
    passwordRenewalRequired: true,
    sessionVersion: 5,
  });
});

it("refuses an absent account whose email now belongs to another account", async () => {
  repository.existsBy.mockResolvedValue(true);
  await expect(insertScopedRestoreAccount(manager, archived)).rejects.toThrow(
    "email is used",
  );
  expect(repository.insert).not.toHaveBeenCalled();
});

it("restores archived notification choices only when there are any", async () => {
  const choice = {
    accountId: "owner",
    type: "announcement",
    channel: "email",
    enabled: false,
  };
  repository.findBy.mockResolvedValue([choice]);
  const rows = await readScopedNotificationPreferences(manager, "owner");
  await restoreNotificationPreferences(manager, rows);
  expect(repository.insert).toHaveBeenCalledExactlyOnceWith([choice]);
  await restoreNotificationPreferences(manager, []);
  expect(repository.insert).toHaveBeenCalledOnce();
});

it("recognizes a permanent account deletion, including one that is not protected yet", async () => {
  repository.existsBy.mockResolvedValue(true);
  await expect(hasPermanentOwnerDeletion(manager, "owner")).resolves.toBe(true);
  expect(repository.existsBy).toHaveBeenCalledWith({
    accountId: "owner",
    state: "permanent",
  });
});
