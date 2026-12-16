import { createHash } from "node:crypto";
import {
  IsNull,
  LessThanOrEqual,
  Not,
  type DataSource,
  type EntityManager,
} from "typeorm";
import type { AdminSession } from "../application/admin-access.js";
import type { LoginOtpSecurity } from "../application/login-challenges.js";
import { beginLoginOtp, verifyLoginOtp } from "../domain/login-otp.js";
import {
  normalizeAccountEmail,
  type AccountLanguage,
} from "../domain/password-account.js";
import { passwordAccount } from "./account-schema.js";
import type { RecordAdminAudit } from "./admin-audit-port.js";
import {
  adminSupportGrants,
  type AdminSupportGrant,
} from "./admin-support-schema.js";
import { lockActiveAdmin } from "./postgres-admin-access.js";

export type SupportSession = AdminSession & { token: string };
type DeliverCode = (
  recipient: { email: string; language: AccountLanguage },
  code: string,
) => Promise<boolean>;
type NewGrantNotice = (
  manager: EntityManager,
  grant: { accountId: string; challengeId: string; startedAt: Date },
) => Promise<void>;

function sessionDigest(session: SupportSession) {
  return createHash("sha256").update(session.token).digest("hex");
}

function belongsTo(grant: AdminSupportGrant, session: SupportSession) {
  return (
    grant.adminVersion === session.version &&
    grant.sessionDigest === sessionDigest(session)
  );
}

async function lockSupportAccount(
  manager: EntityManager,
  identity: { id: string } | { email: string },
  now: Date,
) {
  const account = await manager.getRepository(passwordAccount).findOne({
    where: {
      ...identity,
      verifiedAt: Not(IsNull()),
      deletionStartedAt: IsNull(),
    },
    select: { id: true, deletionDueAt: true },
    lock: { mode: "pessimistic_read" },
  });
  return account && (!account.deletionDueAt || account.deletionDueAt > now)
    ? account.id
    : undefined;
}

export class PostgresAdminSupport {
  constructor(
    private readonly database: DataSource,
    private readonly security: LoginOtpSecurity,
    private readonly recordAudit: RecordAdminAudit,
    private readonly deliverCode: DeliverCode,
    private readonly notify: NewGrantNotice,
    private readonly durationMinutes: number,
    private readonly now = () => new Date(),
  ) {}

  async begin(
    session: SupportSession,
    input: { email: string; reason: string },
  ) {
    const email = normalizeAccountEmail(input.email);
    if (!email) return { status: "missing" } as const;
    const challenge = await this.database.transaction(async (manager) => {
      const recipient = await lockActiveAdmin(
        manager,
        session,
        "pessimistic_write",
      );
      if (!recipient) return { status: "denied" } as const;
      const now = this.now();
      const accountId = await lockSupportAccount(manager, { email }, now);
      if (!accountId) return { status: "missing" } as const;
      const repository = manager.getRepository(adminSupportGrants);
      const previous = await repository.findOne({
        where: { adminId: session.adminId },
        lock: { mode: "pessimistic_write" },
      });
      if (
        previous?.adminVersion === session.version &&
        previous.expiresAt > now
      ) {
        if (previous.startedAt) return { status: "active" } as const;
        return { status: "cooldown", retryAt: previous.expiresAt } as const;
      }
      if (previous?.startedAt)
        await this.audit(manager, previous, "support.ended", now);
      const challengeId = this.security.newId();
      const code = this.security.newCode();
      const otp = beginLoginOtp(now.getTime());
      const expiresAt = new Date(otp.codeExpiresAt);
      await repository.upsert(
        {
          accountId,
          reason: input.reason,
          adminId: session.adminId,
          adminVersion: session.version,
          sessionDigest: sessionDigest(session),
          challengeId,
          codeDigest: this.security.digest(challengeId, code),
          otp,
          expiresAt,
          startedAt: null,
        },
        ["adminId"],
      );
      return {
        status: "issued",
        challengeId,
        expiresAt,
        recipient,
        code,
      } as const;
    });
    if (challenge.status !== "issued") return challenge;
    const { recipient, code, challengeId, expiresAt } = challenge;
    if (!(await this.deliverCode(recipient, code))) {
      await this.database.getRepository(adminSupportGrants).delete({
        adminId: session.adminId,
        challengeId,
      });
      return { status: "mail-unavailable" } as const;
    }
    return { status: "sent", challengeId, expiresAt } as const;
  }

  confirm(session: SupportSession, challengeId: string, code: string) {
    return this.database.transaction(async (manager) => {
      if (!(await lockActiveAdmin(manager, session))) return undefined;
      const repository = manager.getRepository(adminSupportGrants);
      const now = this.now();
      const pending = await repository.findOneBy({
        adminId: session.adminId,
        challengeId,
      });
      if (
        !pending ||
        !(await lockSupportAccount(manager, { id: pending.accountId }, now))
      )
        return undefined;
      const grant = await repository.findOne({
        where: { adminId: session.adminId, challengeId },
        lock: { mode: "pessimistic_write" },
      });
      if (!grant?.otp || !grant.codeDigest || !belongsTo(grant, session))
        return undefined;
      const result = verifyLoginOtp(
        grant.otp,
        this.security.matches(
          grant.codeDigest,
          this.security.digest(challengeId, code),
        ),
        now.getTime(),
      );
      if (result.status !== "verified") {
        await repository.update(
          grant.adminId,
          result.status === "rejected"
            ? { otp: result.challenge }
            : { otp: null, codeDigest: null },
        );
        await this.audit(manager, grant, "support.challenge", now, "denied");
        return undefined;
      }
      const expiresAt = new Date(now.getTime() + this.durationMinutes * 60_000);
      await repository.update(grant.adminId, {
        startedAt: now,
        expiresAt,
        otp: null,
        codeDigest: null,
      });
      await this.audit(manager, grant, "support.started", now);
      await this.notify(manager, {
        accountId: grant.accountId,
        challengeId,
        startedAt: now,
      });
      return { expiresAt };
    });
  }

  use<T>(
    session: SupportSession,
    inspect: (manager: EntityManager, accountId: string) => Promise<T>,
    siteId?: string,
  ) {
    return this.database.transaction(async (manager) => {
      if (!(await lockActiveAdmin(manager, session))) return undefined;
      const now = this.now();
      const repository = manager.getRepository(adminSupportGrants);
      const current = await repository.findOneBy({ adminId: session.adminId });
      if (
        !current?.startedAt ||
        current.expiresAt <= now ||
        !belongsTo(current, session)
      )
        return undefined;
      if (!(await lockSupportAccount(manager, { id: current.accountId }, now)))
        return undefined;
      const grant = await repository.findOne({
        where: { adminId: session.adminId },
        lock: { mode: "pessimistic_read" },
      });
      if (
        !grant?.startedAt ||
        grant.expiresAt <= now ||
        !belongsTo(grant, session)
      )
        return undefined;
      const result = await inspect(manager, grant.accountId);
      await this.audit(
        manager,
        grant,
        "support.inspected",
        now,
        result === undefined ? "denied" : "succeeded",
        siteId,
      );
      return { expiresAt: grant.expiresAt, result };
    });
  }

  end(session: SupportSession) {
    return this.database.transaction(async (manager) => {
      const repository = manager.getRepository(adminSupportGrants);
      const grant = await repository.findOne({
        where: { adminId: session.adminId },
        lock: { mode: "pessimistic_write" },
      });
      if (!grant || !belongsTo(grant, session)) return;
      if (grant.startedAt)
        await this.audit(manager, grant, "support.ended", this.now());
      await repository.delete(grant.adminId);
    });
  }

  static async pruneExpired(
    database: DataSource,
    recordAudit: RecordAdminAudit,
    now: Date,
  ) {
    await database.transaction(async (manager) => {
      const repository = manager.getRepository(adminSupportGrants);
      const grants = await repository.find({
        where: { expiresAt: LessThanOrEqual(now) },
        order: { expiresAt: "ASC" },
        take: 50,
      });
      for (const summary of grants) {
        const grant = await repository.findOne({
          where: { adminId: summary.adminId, expiresAt: LessThanOrEqual(now) },
          lock: { mode: "pessimistic_write", onLocked: "skip_locked" },
        });
        if (!grant) continue;
        if (grant.startedAt)
          await recordAudit(manager, {
            actor: grant.adminId,
            action: "support.expired",
            outcome: "succeeded",
            occurredAt: grant.expiresAt,
            details: { accountId: grant.accountId },
          });
        await repository.delete(grant.adminId);
      }
    });
  }

  private audit(
    manager: EntityManager,
    grant: AdminSupportGrant,
    action: string,
    occurredAt: Date,
    outcome: "succeeded" | "denied" = "succeeded",
    siteId?: string,
  ) {
    return this.recordAudit(manager, {
      actor: grant.adminId,
      action,
      occurredAt,
      outcome,
      details: {
        accountId: grant.accountId,
        ...(siteId && { siteId }),
        ...(action === "support.started" && { reason: grant.reason }),
      },
    });
  }
}
