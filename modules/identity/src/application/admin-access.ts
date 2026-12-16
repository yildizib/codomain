import { beginLoginOtp, type LoginOtp } from "../domain/login-otp.js";
import {
  normalizeAccountEmail,
  type AccountLanguage,
} from "../domain/password-account.js";
import type { LoginOtpSecurity } from "./login-challenges.js";
import type { PasswordAttemptTracker } from "./panel-authentication.js";
import type { PasswordIdentitySecurity } from "./password-identity.js";

export interface AdminIdentity {
  id: string;
  email: string;
  language: AccountLanguage;
  passwordHash: string;
  sessionVersion: number;
}

export interface AdminLoginChallenge {
  digest: string;
  adminId: string;
  adminVersion: number;
  otp: LoginOtp;
  codeDigest: string;
}

export interface AdminAccessStore {
  findAdmin(email: string): Promise<AdminIdentity | null>;
  createChallenge(challenge: AdminLoginChallenge): Promise<void>;
  verifyChallenge(
    digest: string,
    matches: (challenge: AdminLoginChallenge) => boolean,
    recoveryDigests: string[],
  ): Promise<(AdminSession & { newlyVerified: boolean }) | undefined>;
  resendChallenge(
    digest: string,
    codeDigest: string,
  ): Promise<
    | { status: "ready"; admin: AdminIdentity }
    | { status: "rate-limited"; retryAfter: number }
    | { status: "denied" }
  >;
  useRecoveryCode(
    adminId: string,
    version: number,
    digest: string,
  ): Promise<boolean>;
  isActive(session: AdminSession): Promise<boolean>;
}

export interface AdminSession {
  adminId: string;
  version: number;
}

export interface AdminSessions {
  issue(session: AdminSession): Promise<string>;
  read(token: string): Promise<AdminSession | undefined>;
  revoke(token: string): Promise<void>;
}

export class AdminAccess {
  constructor(
    private readonly store: AdminAccessStore,
    private readonly sessions: AdminSessions,
    private readonly attempts: PasswordAttemptTracker & {
      succeeded(email: string): Promise<void>;
    },
    private readonly security: Pick<
      PasswordIdentitySecurity,
      "newLinkToken" | "digestLinkToken"
    >,
    private readonly otp: LoginOtpSecurity,
    private readonly verifyPassword: (
      password: string,
      hash: string | undefined,
    ) => Promise<boolean>,
    private readonly sendCode: (
      admin: AdminIdentity,
      code: string,
    ) => Promise<boolean>,
  ) {}

  async password(input: {
    email: string;
    password: string;
    ip: string;
    recoveryCode?: string;
  }) {
    const email = normalizeAccountEmail(input.email);
    const wait = await this.attempts.retryAfter(input.ip, email);
    if (wait > 0) return { status: "rate-limited", retryAfter: wait } as const;
    const admin = email ? await this.store.findAdmin(email) : null;
    const correct = await this.verifyPassword(
      input.password,
      admin?.passwordHash,
    );
    if (!correct || !admin) {
      const failure = await this.attempts.failed(
        input.ip,
        email,
        admin !== null,
      );
      return failure.retryAfter > 0
        ? ({ status: "rate-limited", retryAfter: failure.retryAfter } as const)
        : ({ status: "denied" } as const);
    }
    if (input.recoveryCode !== undefined) {
      const digest = this.security.digestLinkToken(input.recoveryCode);
      if (
        !digest ||
        !(await this.store.useRecoveryCode(
          admin.id,
          admin.sessionVersion,
          digest,
        ))
      )
        return { status: "denied" } as const;
      await this.attempts.succeeded(admin.email);
      return {
        status: "signed-in",
        token: await this.sessions.issue({
          adminId: admin.id,
          version: admin.sessionVersion,
        }),
      } as const;
    }
    const challenge = this.security.newLinkToken();
    const code = this.otp.newCode();
    await this.store.createChallenge({
      digest: challenge.digest,
      adminId: admin.id,
      adminVersion: admin.sessionVersion,
      otp: beginLoginOtp(Date.now()),
      codeDigest: this.otp.digest(challenge.digest, code),
    });
    if (!(await this.sendCode(admin, code)))
      return { status: "mail-unavailable" } as const;
    await this.attempts.succeeded(admin.email);
    return { status: "otp-required", token: challenge.secret } as const;
  }

  async code(token: string, code: string) {
    const digest = this.security.digestLinkToken(token);
    if (!digest || !/^\d{6}$/.test(code)) return undefined;
    const recoveryCodes = Array.from({ length: 10 }, () =>
      this.security.newLinkToken(),
    );
    const verified = await this.store.verifyChallenge(
      digest,
      (challenge) =>
        this.otp.matches(challenge.codeDigest, this.otp.digest(digest, code)),
      recoveryCodes.map(({ digest }) => digest),
    );
    if (!verified) return undefined;
    return {
      token: await this.sessions.issue({
        adminId: verified.adminId,
        version: verified.version,
      }),
      ...(verified.newlyVerified && {
        recoveryCodes: recoveryCodes.map(({ secret }) => secret),
      }),
    };
  }

  async resend(token: string) {
    const digest = this.security.digestLinkToken(token);
    if (!digest) return { status: "denied" } as const;
    const code = this.otp.newCode();
    const result = await this.store.resendChallenge(
      digest,
      this.otp.digest(digest, code),
    );
    if (result.status !== "ready") return result;
    const delivered = await this.sendCode(result.admin, code);
    return { status: delivered ? "otp-required" : "mail-unavailable" } as const;
  }

  async active(token: string): Promise<boolean> {
    return (await this.authenticatedAdmin(token)) !== undefined;
  }

  async authenticatedAdmin(token: string) {
    return (await this.authenticatedSession(token))?.adminId;
  }

  async authenticatedSession(token: string) {
    const session = await this.sessions.read(token);
    return session && (await this.store.isActive(session))
      ? session
      : undefined;
  }

  logout(token: string): Promise<void> {
    return this.sessions.revoke(token);
  }
}
