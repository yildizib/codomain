import type { DataSource } from "typeorm";
import {
  accountLink,
  accountLinkDelivery,
  passwordAccount,
} from "./account-schema.js";

export class AccountLinkDeliveries {
  constructor(
    private readonly database: DataSource,
    private readonly openToken: (sealed: string, digest: string) => string,
  ) {}

  async owns(id: string): Promise<boolean> {
    return this.database.getRepository(accountLinkDelivery).existsBy({ id });
  }

  async pendingMessage(id: string, now: Date) {
    const delivery = await this.database
      .getRepository(accountLinkDelivery)
      .findOneBy({ id });
    if (!delivery) return undefined;
    const current = await this.database.getRepository(accountLink).findOneBy({
      accountId: delivery.accountId,
      purpose: delivery.purpose,
      digest: delivery.digest,
    });
    if (!current || current.consumedAt || current.expiresAt <= now)
      return undefined;
    const account = await this.database
      .getRepository(passwordAccount)
      .findOneBy({ id: delivery.accountId });
    if (!account) return undefined;
    return {
      accountId: account.id,
      to: account.email,
      language: account.language,
      purpose: delivery.purpose,
      secret: this.openToken(delivery.sealedToken, delivery.digest),
    };
  }

  async discard(id: string): Promise<void> {
    await this.database.getRepository(accountLinkDelivery).delete({ id });
  }
}
