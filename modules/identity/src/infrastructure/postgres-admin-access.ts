import {
  IsNull,
  LessThanOrEqual,
  Not,
  type DataSource,
  type EntityManager,
} from "typeorm";
import type {
  AdminAccessStore,
  AdminLoginChallenge,
  AdminSession,
} from "../application/admin-access.js";
import { resendLoginOtp, verifyLoginOtp } from "../domain/login-otp.js";
import type { RecordAdminAudit } from "./admin-audit-port.js";
import {
  adminAccount,
  adminLoginChallenge,
  adminRecoveryCode,
  adminSetup,
  adminSetupId,
} from "./admin-schema.js";

export function lockActiveAdmin(
  manager: EntityManager,
  session: AdminSession,
  mode: "pessimistic_read" | "pessimistic_write" = "pessimistic_read",
) {
  return manager.getRepository(adminAccount).findOne({
    where: {
      id: session.adminId,
      sessionVersion: session.version,
      verifiedAt: Not(IsNull()),
      disabledAt: IsNull(),
    },
    lock: { mode },
  });
}

export function readOperatorAlertRecipients(manager: EntityManager) {
  return manager.getRepository(adminAccount).find({
    where: { verifiedAt: Not(IsNull()), disabledAt: IsNull() },
    select: { id: true, email: true, language: true },
  });
}

export class PostgresAdminAccess implements AdminAccessStore {
  constructor(
    private readonly database: DataSource,
    private readonly recordAudit: RecordAdminAudit,
  ) {}

  findAdmin(email: string) {
    return this.database
      .getRepository(adminAccount)
      .findOneBy({ email, disabledAt: IsNull() });
  }

  isActive(session: AdminSession) {
    return this.database.getRepository(adminAccount).existsBy({
      id: session.adminId,
      sessionVersion: session.version,
      verifiedAt: Not(IsNull()),
      disabledAt: IsNull(),
    });
  }

  async alertRecipient() {
    const accounts = await this.database.getRepository(adminAccount).find({
      where: { verifiedAt: Not(IsNull()), disabledAt: IsNull() },
      select: { email: true, language: true },
      order: { id: "ASC" },
      take: 1,
    });
    return accounts[0];
  }

  async createChallenge(challenge: AdminLoginChallenge): Promise<void> {
    const repo = this.database.getRepository(adminLoginChallenge);
    await repo.delete({ expiresAt: LessThanOrEqual(new Date()) });
    await repo.insert({
      ...challenge,
      expiresAt: new Date(challenge.otp.codeExpiresAt),
    });
  }

  verifyChallenge(
    digest: string,
    matches: (challenge: AdminLoginChallenge) => boolean,
    recoveryDigests: string[],
  ) {
    return this.database.transaction(async (manager) => {
      const repo = manager.getRepository(adminLoginChallenge);
      const pending = await repo.findOneBy({ digest });
      if (!pending) return undefined;
      const accounts = manager.getRepository(adminAccount);
      const account = await accounts.findOne({
        where: {
          id: pending.adminId,
          sessionVersion: pending.adminVersion,
          disabledAt: IsNull(),
        },
        lock: { mode: "pessimistic_write" },
      });
      if (!account) {
        await repo.delete(digest);
        return undefined;
      }
      const challenge = await repo.findOne({
        where: { digest },
        lock: { mode: "pessimistic_write" },
      });
      if (!challenge) return undefined;
      const now = new Date();
      const result = verifyLoginOtp(
        challenge.otp,
        matches(challenge),
        now.getTime(),
      );
      if (result.status === "rejected") {
        await repo.update(digest, { otp: result.challenge });
      } else {
        await repo.delete(digest);
      }
      await this.recordAudit(manager, {
        occurredAt: now,
        actor: challenge.adminId,
        action: "login.email-otp",
        outcome: result.status === "verified" ? "succeeded" : "denied",
      });
      if (result.status !== "verified") return undefined;
      const newlyVerified = !account.verifiedAt;
      if (newlyVerified) {
        await accounts.update(account.id, { verifiedAt: now });
        await manager
          .getRepository(adminRecoveryCode)
          .insert(
            recoveryDigests.map((digest) => ({ adminId: account.id, digest })),
          );
      }
      return {
        adminId: account.id,
        version: account.sessionVersion,
        newlyVerified,
      };
    });
  }

  async useRecoveryCode(
    adminId: string,
    version: number,
    digest: string,
  ): Promise<boolean> {
    return this.database.transaction(async (manager) => {
      if (!(await lockActiveAdmin(manager, { adminId, version }))) return false;
      const used = await manager.getRepository(adminRecoveryCode).delete({
        digest,
        adminId,
      });
      const accepted = used.affected === 1;
      await this.recordAudit(manager, {
        occurredAt: new Date(),
        actor: adminId,
        action: "login.recovery-code",
        outcome: accepted ? "succeeded" : "denied",
      });
      return accepted;
    });
  }

  resendChallenge(digest: string, codeDigest: string) {
    return this.database.transaction(async (manager) => {
      const repo = manager.getRepository(adminLoginChallenge);
      const challenge = await repo.findOne({
        where: { digest },
        lock: { mode: "pessimistic_write" },
      });
      if (!challenge) return { status: "denied" } as const;
      const result = resendLoginOtp(challenge.otp, Date.now());
      if (result.status === "cooldown")
        return {
          status: "rate-limited",
          retryAfter: result.retryAfter,
        } as const;
      if (result.status !== "resend") return { status: "denied" } as const;
      const admin = await manager.getRepository(adminAccount).findOneBy({
        id: challenge.adminId,
        sessionVersion: challenge.adminVersion,
        disabledAt: IsNull(),
      });
      if (!admin) return { status: "denied" } as const;
      await repo.update(digest, {
        otp: result.challenge,
        expiresAt: new Date(result.challenge.codeExpiresAt),
        codeDigest,
      });
      return { status: "ready", admin } as const;
    });
  }

  async customerAccessOpen(): Promise<boolean> {
    const setup = await this.database.getRepository(adminSetup).findOneOrFail({
      where: { id: adminSetupId },
      select: { customerAccessOpen: true },
    });
    return setup.customerAccessOpen;
  }

  async pruneExpired(now: Date): Promise<void> {
    await this.database
      .getRepository(adminLoginChallenge)
      .delete({ expiresAt: LessThanOrEqual(now) });
    await this.database
      .getRepository(adminSetup)
      .update(
        { id: adminSetupId, completed: false, expiresAt: LessThanOrEqual(now) },
        { tokenDigest: null, grantDigest: null, draft: null },
      );
  }
}
