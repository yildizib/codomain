import { createHash } from "node:crypto";
import { EntitySchema, type DataSource, type EntityManager } from "typeorm";
import type {
  AdminIdentity,
  AdminSession,
} from "../application/admin-access.js";
import type { LoginOtpSecurity } from "../application/login-challenges.js";
import type { PasswordAttemptTracker } from "../application/panel-authentication.js";
import {
  beginLoginOtp,
  verifyLoginOtp,
  type LoginOtp,
} from "../domain/login-otp.js";
import { adminAccount } from "./admin-schema.js";
import { verifyPassword } from "./password-crypto.js";
import { lockActiveAdmin } from "./postgres-admin-access.js";
type AdminActionSession = AdminSession & { token: string };

export interface AdminActionChallenge {
  adminId: string;
  version: number;
  sessionDigest: string;
  commandDigest: string;
  challengeId: string;
  codeDigest: string | null;
  otp: LoginOtp;
}

export const adminActionChallenge = new EntitySchema<AdminActionChallenge>({
  name: "AdminActionChallenge",
  tableName: "identity_admin_action_challenge",
  columns: {
    adminId: { name: "admin_id", type: "uuid", primary: true },
    version: { type: "integer" },
    sessionDigest: { name: "session_digest", type: "varchar", length: 64 },
    commandDigest: { name: "command_digest", type: "varchar", length: 64 },
    challengeId: { name: "challenge_id", type: "uuid" },
    codeDigest: {
      name: "code_digest",
      type: "varchar",
      length: 64,
      nullable: true,
    },
    otp: { type: "jsonb" },
  },
});

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export class PostgresAdminActionChallenges {
  constructor(
    private readonly database: DataSource,
    private readonly attempts: PasswordAttemptTracker,
    private readonly otpSecurity: LoginOtpSecurity,
    private readonly deliver: (
      admin: Pick<AdminIdentity, "email" | "language">,
      code: string,
    ) => Promise<boolean>,
    private readonly clock = () => Date.now(),
  ) {}

  async begin(
    session: AdminActionSession,
    command: string,
    password: string,
    ip: string,
  ) {
    const admin = await this.database.getRepository(adminAccount).findOneBy({
      id: session.adminId,
      sessionVersion: session.version,
    });
    if (!admin?.verifiedAt || admin.disabledAt)
      return { status: "denied" } as const;
    const wait = await this.attempts.retryAfter(ip, admin.email);
    if (wait > 0) return { status: "rate-limited", retryAfter: wait } as const;
    if (!(await verifyPassword(password, admin.passwordHash))) {
      const failure = await this.attempts.failed(ip, admin.email, true);
      return failure.retryAfter
        ? ({ status: "rate-limited", retryAfter: failure.retryAfter } as const)
        : ({ status: "denied" } as const);
    }
    const issued = await this.database.transaction(async (manager) => {
      const active = await lockActiveAdmin(
        manager,
        session,
        "pessimistic_write",
      );
      if (!active || active.passwordHash !== admin.passwordHash)
        return { status: "denied" } as const;
      const repository = manager.getRepository(adminActionChallenge);
      const previous = await repository.findOneBy({ adminId: session.adminId });
      const now = this.clock();
      if (previous?.version === session.version && previous.otp.resendAt > now)
        return {
          status: "rate-limited",
          retryAfter: Math.ceil((previous.otp.resendAt - now) / 1000),
        } as const;
      const challengeId = this.otpSecurity.newId();
      const code = this.otpSecurity.newCode();
      const otp = beginLoginOtp(now);
      await repository.upsert(
        {
          adminId: session.adminId,
          version: session.version,
          sessionDigest: digest(session.token),
          commandDigest: digest(command),
          challengeId,
          codeDigest: this.otpSecurity.digest(challengeId, code),
          otp,
        },
        ["adminId"],
      );
      return {
        status: "issued",
        challengeId,
        code,
        expiresAt: new Date(otp.codeExpiresAt),
      } as const;
    });
    if (issued.status !== "issued") return issued;
    const { challengeId, expiresAt, code } = issued;
    if (!(await this.deliver(admin, code)))
      return { status: "mail-unavailable" } as const;
    return { status: "sent", challengeId, expiresAt } as const;
  }

  confirm<Result>(
    session: AdminActionSession,
    command: string,
    challengeId: string,
    code: string,
    apply: (manager: EntityManager) => Promise<Result>,
  ) {
    return this.database.transaction(async (manager) => {
      if (!(await lockActiveAdmin(manager, session))) return undefined;
      const repository = manager.getRepository(adminActionChallenge);
      const pending = await repository.findOne({
        where: {
          adminId: session.adminId,
          version: session.version,
          sessionDigest: digest(session.token),
          commandDigest: digest(command),
          challengeId,
        },
        lock: { mode: "pessimistic_write" },
      });
      if (!pending?.codeDigest) return undefined;
      const proof = verifyLoginOtp(
        pending.otp,
        this.otpSecurity.matches(
          pending.codeDigest,
          this.otpSecurity.digest(challengeId, code),
        ),
        this.clock(),
      );
      if (proof.status === "rejected") {
        await repository.update(session.adminId, { otp: proof.challenge });
        return undefined;
      }
      await repository.update(session.adminId, { codeDigest: null });
      if (proof.status !== "verified") return undefined;
      return apply(manager);
    });
  }
}
