import { randomUUID } from "node:crypto";
import {
  IsNull,
  Not,
  QueryFailedError,
  type DataSource,
  type EntityManager,
} from "typeorm";
import type {
  GoogleAccountStore,
  GoogleIdentity,
  GoogleRegistration,
} from "../application/google-accounts.js";
import type {
  NewPasswordAccount,
  PasswordAccountStore,
  PendingAccountLink,
} from "../application/password-identity.js";
import {
  accountLink,
  accountLinkDelivery,
  googleCredential,
  passwordAccount,
  type PasswordAccountRow,
} from "./account-schema.js";

export function readCustomerAlertRecipient(
  manager: EntityManager,
  accountId: string,
) {
  return manager.getRepository(passwordAccount).findOne({
    where: { id: accountId },
    select: { email: true, language: true },
  });
}

function duplicateConstraint(error: unknown): string | undefined {
  if (!(error instanceof QueryFailedError)) return undefined;
  const driver: unknown = error.driverError;
  return !!driver &&
    typeof driver === "object" &&
    "code" in driver &&
    driver.code === "23505" &&
    "constraint" in driver &&
    typeof driver.constraint === "string"
    ? driver.constraint
    : undefined;
}

export class PostgresPasswordAccounts
  implements PasswordAccountStore, GoogleAccountStore
{
  constructor(
    private readonly database: DataSource,
    private readonly sealToken: (secret: string, digest: string) => string,
    private readonly recordDelivery: (
      manager: EntityManager,
      id: string,
      now: Date,
    ) => Promise<void>,
    private readonly recordPasswordChange?: (
      manager: EntityManager,
      accountId: string,
      sessionVersion: number,
      occurredAt: Date,
    ) => Promise<void>,
  ) {}
  async saveOnboarding(
    id: string,
    sessionVersion: number,
    step: PasswordAccountRow["onboardingStep"],
    status: PasswordAccountRow["onboardingStatus"],
  ) {
    const result = await this.database.getRepository(passwordAccount).update(
      {
        id,
        sessionVersion,
        verifiedAt: Not(IsNull()),
        deletionDueAt: IsNull(),
      },
      { onboardingStep: step, onboardingStatus: status },
    );
    return result.affected === 1;
  }
  async setProfileLanguage(
    id: string,
    sessionVersion: number,
    language: PasswordAccountRow["language"],
  ) {
    const result = await this.database.getRepository(passwordAccount).update(
      {
        id,
        sessionVersion,
        verifiedAt: Not(IsNull()),
        deletionDueAt: IsNull(),
      },
      { language },
    );
    return result.affected === 1;
  }

  async register(
    account: NewPasswordAccount,
    link: PendingAccountLink,
  ): Promise<boolean> {
    try {
      await this.database.transaction(async (manager) => {
        const { policies, ...profile } = account;
        await manager.getRepository(passwordAccount).insert({
          ...profile,
          termsVersion: policies.terms,
          privacyVersion: policies.privacy,
          verifiedAt: null,
          sessionVersion: 0,
        });
        await this.writeLink(manager, account.id, link);
      });
      return true;
    } catch (error) {
      if (duplicateConstraint(error) === "uq_identity_account_email")
        return false;
      throw error;
    }
  }

  async replaceLink(email: string, link: PendingAccountLink): Promise<void> {
    await this.database.transaction(async (manager) => {
      const account = await manager.getRepository(passwordAccount).findOne({
        where: { email },
        lock: { mode: "pessimistic_write" },
      });
      if (!account || (link.purpose === "verify-email" && account.verifiedAt))
        return;
      await this.writeLink(manager, account.id, link);
    });
  }

  async verifyEmail(digest: string, now: () => Date): Promise<boolean> {
    return Boolean(
      await this.consumeLink(
        "verify-email",
        digest,
        now,
        async (manager, accountId, consumedAt) => {
          await manager
            .getRepository(passwordAccount)
            .update({ id: accountId }, { verifiedAt: consumedAt });
        },
      ),
    );
  }

  async resetPassword(
    digest: string,
    passwordHash: string,
    now: () => Date,
  ): Promise<string | undefined> {
    return this.consumeLink(
      "reset-password",
      digest,
      now,
      async (manager, accountId, consumedAt) => {
        const accounts = manager.getRepository(passwordAccount);
        await accounts.update(
          { id: accountId },
          { passwordHash, passwordRenewalRequired: false },
        );
        await accounts.increment({ id: accountId }, "sessionVersion", 1);
        if (this.recordPasswordChange) {
          const account = await accounts.findOneOrFail({
            where: { id: accountId },
            select: { sessionVersion: true },
          });
          await this.recordPasswordChange(
            manager,
            accountId,
            account.sessionVersion,
            consumedAt,
          );
        }
      },
    );
  }

  async findByEmail(email: string) {
    return this.database.getRepository(passwordAccount).findOneBy({ email });
  }

  async findById(id: string) {
    return this.database.getRepository(passwordAccount).findOneBy({ id });
  }

  async configureLoginOtp(
    id: string,
    expectedVersion: number,
    enabled: boolean,
  ) {
    const result = await this.database
      .getRepository(passwordAccount)
      .update(
        { id, sessionVersion: expectedVersion, deletionDueAt: IsNull() },
        { loginOtpEnabled: enabled, sessionVersion: expectedVersion + 1 },
      );
    return result.affected === 1;
  }

  async findByGoogleSubject(subject: string) {
    const credential = await this.database
      .getRepository(googleCredential)
      .findOneBy({ subject });
    return credential ? this.findById(credential.accountId) : null;
  }

  async createGoogleAccount(
    identity: GoogleIdentity,
    registration: GoogleRegistration,
    acceptedAt: Date,
  ) {
    const account = {
      id: randomUUID(),
      email: identity.email,
      passwordHash: null,
      language: registration.language,
      termsVersion: registration.policies.terms,
      privacyVersion: registration.policies.privacy,
      acceptedAt,
      verifiedAt: acceptedAt,
      sessionVersion: 0,
      loginOtpEnabled: false,
    };
    try {
      await this.database.transaction(async (manager) => {
        await manager.getRepository(passwordAccount).insert(account);
        await manager.getRepository(googleCredential).insert({
          accountId: account.id,
          subject: identity.subject,
        });
      });
      return account;
    } catch (error) {
      const constraint = duplicateConstraint(error);
      if (
        constraint === "uq_identity_google_subject" ||
        constraint === "uq_identity_account_email"
      ) {
        return this.findByGoogleSubject(identity.subject);
      }
      throw error;
    }
  }

  async linkGoogleAccount(
    identity: GoogleIdentity,
    accountId: string,
    expectedVersion: number,
  ): Promise<boolean> {
    try {
      return await this.database.transaction(async (manager) => {
        const account = await manager.getRepository(passwordAccount).findOne({
          where: { id: accountId },
          lock: { mode: "pessimistic_write" },
        });
        if (
          !account?.verifiedAt ||
          account.deletionDueAt !== null ||
          account.email !== identity.email ||
          account.sessionVersion !== expectedVersion
        )
          return false;
        const credentials = manager.getRepository(googleCredential);
        const current = await credentials.findOneBy({ accountId });
        if (current) return current.subject === identity.subject;
        await credentials.insert({ accountId, subject: identity.subject });
        return true;
      });
    } catch (error) {
      if (duplicateConstraint(error) === "uq_identity_google_subject")
        return false;
      throw error;
    }
  }

  private async writeLink(
    manager: EntityManager,
    accountId: string,
    link: PendingAccountLink,
  ): Promise<void> {
    await manager.getRepository(accountLink).upsert(
      {
        accountId,
        purpose: link.purpose,
        digest: link.digest,
        expiresAt: link.expiresAt,
        consumedAt: null,
      },
      ["accountId", "purpose"],
    );
    const deliveryId = randomUUID();
    await manager.getRepository(accountLinkDelivery).insert({
      id: deliveryId,
      accountId,
      purpose: link.purpose,
      digest: link.digest,
      sealedToken: this.sealToken(link.secret, link.digest),
      createdAt: link.issuedAt,
    });
    await this.recordDelivery(manager, deliveryId, link.issuedAt);
  }

  private async consumeLink(
    purpose: PendingAccountLink["purpose"],
    digest: string,
    now: () => Date,
    apply: (
      manager: EntityManager,
      accountId: string,
      consumedAt: Date,
    ) => Promise<void>,
  ): Promise<string | undefined> {
    return this.database.transaction(async (manager) => {
      const links = manager.getRepository(accountLink);
      const found = await links.findOneBy({ purpose, digest });
      if (!found) return undefined;
      // Replace and consume both take the account lock before changing the active link.
      await manager.getRepository(passwordAccount).findOneOrFail({
        where: { id: found.accountId },
        lock: { mode: "pessimistic_write" },
      });
      const current = await links.findOneBy({
        accountId: found.accountId,
        purpose,
      });
      const consumedAt = now();
      if (
        !current ||
        current.digest !== digest ||
        current.consumedAt ||
        current.expiresAt <= consumedAt
      ) {
        return undefined;
      }
      await apply(manager, found.accountId, consumedAt);
      await links.update(
        { accountId: found.accountId, purpose },
        { consumedAt },
      );
      return found.accountId;
    });
  }
}
