import { randomUUID } from "node:crypto";
import { QueryFailedError, type DataSource, type EntityManager } from "typeorm";
import type {
  NewPasswordAccount,
  PasswordAccountStore,
  PendingAccountLink,
} from "../application/password-identity.js";
import {
  accountLink,
  accountLinkDelivery,
  passwordAccount,
} from "./account-schema.js";

function duplicateAddress(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driver: unknown = error.driverError;
  return (
    !!driver &&
    typeof driver === "object" &&
    "code" in driver &&
    driver.code === "23505" &&
    "constraint" in driver &&
    driver.constraint === "uq_identity_account_email"
  );
}

export class PostgresPasswordAccounts implements PasswordAccountStore {
  constructor(
    private readonly database: DataSource,
    private readonly sealToken: (secret: string, digest: string) => string,
    private readonly recordDelivery: (
      manager: EntityManager,
      id: string,
      now: Date,
    ) => Promise<void>,
  ) {}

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
      if (duplicateAddress(error)) return false;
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
      async (manager, accountId) => {
        const accounts = manager.getRepository(passwordAccount);
        await accounts.update({ id: accountId }, { passwordHash });
        await accounts.increment({ id: accountId }, "sessionVersion", 1);
      },
    );
  }

  async findByEmail(email: string) {
    return this.database.getRepository(passwordAccount).findOneBy({ email });
  }

  async findById(id: string) {
    return this.database.getRepository(passwordAccount).findOneBy({ id });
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
