import { randomUUID } from "node:crypto";
import { LessThanOrEqual, type DataSource, type EntityManager } from "typeorm";
import type {
  LoginChallenge,
  LoginChallengeChange,
  LoginChallengeStore,
} from "../application/login-challenges.js";
import {
  loginChallenge,
  loginCodeDelivery,
  passwordAccount,
} from "./account-schema.js";

export class PostgresLoginChallenges implements LoginChallengeStore {
  constructor(
    private readonly database: DataSource,
    private readonly cipher: {
      seal(secret: string, context: string): string;
      open(ciphertext: string, context: string): string;
    },
    private readonly recordDelivery: (
      manager: EntityManager,
      id: string,
      now: Date,
    ) => Promise<void>,
  ) {}

  async start(
    id: string,
    challenge: LoginChallenge,
    code: string,
  ): Promise<void> {
    await this.database.transaction(async (manager) => {
      await manager.getRepository(loginChallenge).insert({
        id,
        accountId: challenge.details.accountId,
        state: challenge,
        expiresAt: new Date(challenge.otp.codeExpiresAt),
      });
      await this.queueCode(manager, id, challenge.codeDigest, code);
    });
  }

  async change<Result>(
    id: string,
    decide: (challenge: LoginChallenge) => LoginChallengeChange<Result>,
  ): Promise<Result | undefined> {
    return this.database.transaction(async (manager) => {
      const challenges = manager.getRepository(loginChallenge);
      const current = await challenges.findOne({
        where: { id },
        lock: { mode: "pessimistic_write" },
      });
      if (!current) return undefined;
      if (!(await this.currentAccount(manager, current.state))) {
        await challenges.delete({ id });
        return undefined;
      }
      const decision = decide(current.state);
      if (decision.action === "delete") await challenges.delete({ id });
      if (decision.action === "replace") {
        await challenges.update(
          { id },
          {
            state: decision.next,
            expiresAt: new Date(decision.next.otp.codeExpiresAt),
          },
        );
        if (decision.code)
          await this.queueCode(
            manager,
            id,
            decision.next.codeDigest,
            decision.code,
          );
      }
      return decision.result;
    });
  }

  async owns(id: string) {
    return this.database.getRepository(loginCodeDelivery).existsBy({ id });
  }

  async pendingCode(id: string, now: Date) {
    const delivery = await this.database
      .getRepository(loginCodeDelivery)
      .findOneBy({ id });
    if (!delivery) return undefined;
    const challenge = await this.database
      .getRepository(loginChallenge)
      .findOneBy({ id: delivery.challengeId });
    if (
      !challenge ||
      challenge.expiresAt <= now ||
      challenge.state.codeDigest !== delivery.codeDigest
    )
      return undefined;
    const account = await this.currentAccount(
      this.database.manager,
      challenge.state,
    );
    if (!account) return undefined;
    return {
      email: account.email,
      language: account.language,
      code: this.cipher.open(delivery.sealedCode, delivery.codeDigest),
    };
  }

  async discard(id: string) {
    await this.database.getRepository(loginCodeDelivery).delete({ id });
  }

  async discardExpired(now: Date) {
    await this.database
      .getRepository(loginChallenge)
      .delete({ expiresAt: LessThanOrEqual(now) });
  }

  private async currentAccount(
    manager: EntityManager,
    challenge: LoginChallenge,
  ) {
    return manager.getRepository(passwordAccount).findOneBy({
      id: challenge.details.accountId,
      sessionVersion: challenge.details.credentialVersion,
      loginOtpEnabled: true,
    });
  }

  private async queueCode(
    manager: EntityManager,
    challengeId: string,
    codeDigest: string,
    code: string,
  ) {
    const id = randomUUID();
    await manager.getRepository(loginCodeDelivery).insert({
      id,
      challengeId,
      codeDigest,
      sealedCode: this.cipher.seal(code, codeDigest),
    });
    await this.recordDelivery(manager, id, new Date());
  }
}
