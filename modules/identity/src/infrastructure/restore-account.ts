import type { EntityManager } from "typeorm";
import { passwordAccount, type PasswordAccountRow } from "./account-schema.js";

type ScopedAccount = Omit<PasswordAccountRow, "passwordHash">;

// The password hash is a credential and never leaves its database.
export function readScopedRestoreAccount(
  manager: EntityManager,
  accountId: string,
): Promise<ScopedAccount | null> {
  return manager.getRepository(passwordAccount).findOne({
    where: { id: accountId },
    select: {
      id: true,
      email: true,
      language: true,
      termsVersion: true,
      privacyVersion: true,
      acceptedAt: true,
      verifiedAt: true,
      sessionVersion: true,
      deletionDueAt: true,
      deletionStartedAt: true,
      administratorDeletion: true,
      passwordRenewalRequired: true,
      suspendedAt: true,
      suspensionEndsAt: true,
      suspensionCleanupPending: true,
      loginOtpEnabled: true,
      onboardingStep: true,
      onboardingStatus: true,
    },
  });
}

// Email, consent, sign-in security and restrictions stay as they are now.
export async function replaceScopedRestoreAccount(
  manager: EntityManager,
  { id, language, onboardingStep, onboardingStatus }: ScopedAccount,
) {
  const result = await manager
    .getRepository(passwordAccount)
    .update(id, { language, onboardingStep, onboardingStatus });
  if (result.affected !== 1)
    throw new Error("The selected account is unavailable.");
}

// The owner must set a new password by email. No archived credential returns.
export async function insertScopedRestoreAccount(
  manager: EntityManager,
  archived: ScopedAccount,
) {
  const accounts = manager.getRepository(passwordAccount);
  if (await accounts.existsBy({ email: archived.email }))
    throw new Error("The archived account email is used by another account.");
  await accounts.insert({
    ...archived,
    passwordHash: null,
    passwordRenewalRequired: true,
    sessionVersion: archived.sessionVersion + 1,
  });
}
