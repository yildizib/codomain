import { randomUUID } from "node:crypto";
import {
  LessThanOrEqual,
  MoreThan,
  type DataSource,
  type EntityManager,
} from "typeorm";
import type {
  LoginChallenge,
  LoginChallengeChange,
  LoginChallengeStore,
  LoginDetails,
  LoginOtpSecurity,
  OwnerActionProof,
  OwnerActionPurpose,
} from "../application/login-challenges.js";
import { beginLoginOtp, verifyLoginOtp } from "../domain/login-otp.js";
import {
  loginChallenge,
  loginCodeDelivery,
  passwordAccount,
  type PasswordAccountRow,
} from "./account-schema.js";

function canVerifyOwnerAction(
  account: PasswordAccountRow | null,
  purpose: OwnerActionPurpose,
  now: Date,
): account is PasswordAccountRow {
  if (
    !account?.verifiedAt ||
    account.deletionStartedAt ||
    (account.deletionDueAt && account.deletionDueAt <= now)
  )
    return false;
  if (purpose === "schedule-deletion") return account.deletionDueAt === null;
  if (purpose === "cancel-deletion")
    return account.deletionDueAt !== null && !account.administratorDeletion;
  return true;
}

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
      if (!current || current.state.ownerAction) return undefined;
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

  beginOwnerAction(
    details: LoginDetails,
    proof: Pick<OwnerActionProof, "purpose" | "sessionDigest">,
    security: LoginOtpSecurity,
    clock: () => Date = () => new Date(),
  ) {
    return this.database.transaction(async (manager) => {
      const account = await manager.getRepository(passwordAccount).findOne({
        where: {
          id: details.accountId,
          sessionVersion: details.credentialVersion,
        },
        lock: { mode: "pessimistic_write" },
      });
      const now = clock();
      if (!canVerifyOwnerAction(account, proof.purpose, now)) {
        return { status: "unavailable" } as const;
      }
      const challenges = manager.getRepository(loginChallenge);
      const outstanding = await challenges.findOneBy({
        accountId: details.accountId,
        purpose: proof.purpose,
        expiresAt: MoreThan(now),
      });
      if (outstanding)
        return { status: "cooldown", retryAt: outstanding.expiresAt } as const;
      const id = security.newId();
      const code = security.newCode();
      const otp = beginLoginOtp(now.getTime());
      const codeDigest = security.digest(id, code);
      const expiresAt = new Date(otp.codeExpiresAt);
      await challenges.insert({
        id,
        accountId: details.accountId,
        expiresAt,
        purpose: proof.purpose,
        state: { details, otp, codeDigest, ownerAction: proof },
      });
      await this.queueCode(manager, id, codeDigest, code);
      return { status: "sent", id, expiresAt } as const;
    });
  }

  confirmOwnerAction<Result>(
    input: {
      id: string;
      code: string;
      accountId: string;
      credentialVersion: number;
      purpose: OwnerActionPurpose;
      sessionDigest: string;
    },
    security: LoginOtpSecurity,
    apply: (manager: EntityManager, now: Date) => Promise<Result>,
    clock: () => Date = () => new Date(),
  ) {
    return this.database.transaction(async (manager) => {
      const challenges = manager.getRepository(loginChallenge);
      const current = await challenges.findOne({
        where: {
          id: input.id,
          accountId: input.accountId,
          purpose: input.purpose,
        },
        lock: { mode: "pessimistic_write" },
      });
      const proof = current?.state.ownerAction;
      if (
        !current ||
        !proof ||
        proof.consumed ||
        proof.purpose !== input.purpose ||
        !security.matches(proof.sessionDigest, input.sessionDigest) ||
        current.state.details.credentialVersion !== input.credentialVersion
      )
        return { status: "unavailable" } as const;
      const account = await manager.getRepository(passwordAccount).findOne({
        where: { id: input.accountId, sessionVersion: input.credentialVersion },
        lock: { mode: "pessimistic_write" },
      });
      const now = clock();
      if (!canVerifyOwnerAction(account, input.purpose, now))
        return { status: "unavailable" } as const;
      const result = verifyLoginOtp(
        current.state.otp,
        security.matches(
          current.state.codeDigest,
          security.digest(input.id, input.code),
        ),
        now.getTime(),
      );
      if (result.status === "expired")
        return { status: "unavailable" } as const;
      if (result.status === "rejected") {
        await challenges.update(current.id, {
          state: { ...current.state, otp: result.challenge },
        });
        return { status: "rejected" } as const;
      }
      await challenges.update(current.id, {
        state: { ...current.state, ownerAction: { ...proof, consumed: true } },
      });
      if (result.status === "ended") return { status: "unavailable" } as const;
      return { status: "verified", result: await apply(manager, now) } as const;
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
    const proof = challenge.state.ownerAction;
    let account: PasswordAccountRow | null;
    if (proof) {
      if (proof.consumed) return undefined;
      const { accountId, credentialVersion } = challenge.state.details;
      account = await this.database.getRepository(passwordAccount).findOneBy({
        id: accountId,
        sessionVersion: credentialVersion,
      });
      if (!canVerifyOwnerAction(account, proof.purpose, now)) return undefined;
    } else {
      account = await this.currentAccount(
        this.database.manager,
        challenge.state,
      );
    }
    if (!account) return undefined;
    return {
      accountId: account.id,
      email: account.email,
      language: account.language,
      code: this.cipher.open(delivery.sealedCode, delivery.codeDigest),
      ...(proof && { purpose: proof.purpose }),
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
