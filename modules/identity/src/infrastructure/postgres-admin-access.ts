import { randomUUID } from "node:crypto";
import { LessThan, LessThanOrEqual, type DataSource } from "typeorm";
import type {
  AdminAccessStore,
  AdminLoginChallenge,
} from "../application/admin-access.js";
import { resendLoginOtp, verifyLoginOtp } from "../domain/login-otp.js";
import {
  adminAccount,
  adminAudit,
  adminLoginChallenge,
  adminRecoveryCode,
  adminSetup,
  adminSetupId,
} from "./admin-schema.js";

export class PostgresAdminAccess implements AdminAccessStore {
  constructor(private readonly database: DataSource) {}

  findAdmin(email: string) {
    return this.database.getRepository(adminAccount).findOneBy({ email });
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
  ) {
    return this.database.transaction(async (manager) => {
      const repo = manager.getRepository(adminLoginChallenge);
      const challenge = await repo.findOne({
        where: { digest },
        lock: { mode: "pessimistic_write" },
      });
      if (!challenge) return undefined;
      const result = verifyLoginOtp(
        challenge.otp,
        matches(challenge),
        Date.now(),
      );
      if (result.status === "rejected") {
        await repo.update(digest, { otp: result.challenge });
      } else {
        await repo.delete(digest);
      }
      await manager.getRepository(adminAudit).insert({
        id: randomUUID(),
        occurredAt: new Date(),
        actor: challenge.adminId,
        action: "login.email-otp",
        outcome: result.status === "verified" ? "succeeded" : "denied",
      });
      return result.status === "verified" ? challenge.adminId : undefined;
    });
  }

  async useRecoveryCode(adminId: string, digest: string): Promise<boolean> {
    return this.database.transaction(async (manager) => {
      const used = await manager.getRepository(adminRecoveryCode).delete({
        digest,
        adminId,
      });
      const accepted = used.affected === 1;
      await manager.getRepository(adminAudit).insert({
        id: randomUUID(),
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
      const admin = await manager.getRepository(adminAccount).findOneByOrFail({
        id: challenge.adminId,
      });
      await repo.update(digest, {
        otp: result.challenge,
        expiresAt: new Date(result.challenge.codeExpiresAt),
        codeDigest,
      });
      return { status: "ready", admin } as const;
    });
  }

  async activeSmtp(): Promise<string | null> {
    const setup = await this.database
      .getRepository(adminSetup)
      .findOneByOrFail({
        id: adminSetupId,
      });
    return setup.smtpEnvelope;
  }

  async customerAccessOpen(): Promise<boolean> {
    const setup = await this.database.getRepository(adminSetup).findOneOrFail({
      where: { id: adminSetupId },
      select: { customerAccessOpen: true },
    });
    return setup.customerAccessOpen;
  }

  async pruneExpired(now: Date): Promise<void> {
    const twoYearsAgo = new Date(now);
    twoYearsAgo.setUTCFullYear(now.getUTCFullYear() - 2);
    await this.database
      .getRepository(adminAudit)
      .delete({ occurredAt: LessThan(twoYearsAgo) });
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

  repairSmtp(
    previousEnvelope: string | null,
    proposedEnvelope: string | undefined,
    action: "smtp.restore-local" | "smtp.repair-external",
  ): Promise<boolean> {
    return this.database.transaction(async (manager) => {
      const setup = manager.getRepository(adminSetup);
      const current = await setup.findOneOrFail({
        where: { id: adminSetupId },
        lock: { mode: "pessimistic_write" },
      });
      const changed =
        proposedEnvelope !== undefined &&
        current.completed &&
        current.smtpEnvelope === previousEnvelope;
      if (changed)
        await setup.update(adminSetupId, { smtpEnvelope: proposedEnvelope });
      await manager.getRepository(adminAudit).insert({
        id: randomUUID(),
        occurredAt: new Date(),
        actor: "host-cli",
        action,
        outcome: changed ? "succeeded" : proposedEnvelope ? "denied" : "failed",
      });
      return changed;
    });
  }
}
