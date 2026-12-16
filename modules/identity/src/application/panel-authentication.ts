import { normalizeAccountEmail } from "../domain/password-account.js";

export interface PanelAccount {
  id: string;
  passwordHash: string | null;
  verifiedAt: Date | null;
  sessionVersion: number;
  loginOtpEnabled?: boolean;
  deletionDueAt?: Date | null;
  deletionStartedAt?: Date | null;
  passwordRenewalRequired?: boolean;
}

export interface PanelAccountLookup {
  findByEmail(email: string): Promise<PanelAccount | null>;
  findById(id: string): Promise<PanelAccount | null>;
}

export interface PasswordAttemptTracker {
  retryAfter(ip: string, email: string | undefined): Promise<number>;
  failed(
    ip: string,
    email: string | undefined,
    known: boolean,
  ): Promise<{
    retryAfter: number;
    accountFailures: number;
  }>;
}

export interface PanelSessionRecord {
  accountId: string;
  sessionVersion: number;
  csrfDigest: string;
  expiresAt: number;
  device?: string;
  browser?: string;
  ip?: string;
  lastActivityAt?: number;
  authenticatedAt?: number;
  authenticationMethod?: "password" | "google";
}

export interface PanelSessions {
  read(token: string): Promise<PanelSessionRecord | undefined>;
  matchesCsrf(session: PanelSessionRecord, csrfToken: string): boolean;
  revoke(token: string): Promise<void>;
}

export class PanelAuthentication {
  constructor(
    private readonly accounts: PanelAccountLookup,
    private readonly attempts: PasswordAttemptTracker,
    private readonly sessions: PanelSessions,
    private readonly verifyPassword: (
      password: string,
      hash: string | undefined,
    ) => Promise<boolean>,
  ) {}

  async verifyCredentials(rawEmail: string, password: string, ip: string) {
    const email = normalizeAccountEmail(rawEmail);
    const cooldown = await this.attempts.retryAfter(ip, email);
    if (cooldown > 0)
      return { status: "rate-limited", retryAfter: cooldown } as const;
    const account = email ? await this.accounts.findByEmail(email) : null;
    const matched = await this.verifyPassword(
      password,
      account?.passwordHash ?? undefined,
    );
    if (!matched || !account?.passwordHash || !email) {
      const { retryAfter, accountFailures } = await this.attempts.failed(
        ip,
        email,
        Boolean(account),
      );
      const failure = { accountId: account?.id ?? null, accountFailures };
      return retryAfter > 0
        ? ({ status: "rate-limited", retryAfter, failure } as const)
        : ({ status: "invalid-credentials", failure } as const);
    }
    return { status: "verified", account } as const;
  }

  async read(token: string) {
    const session = await this.sessions.read(token);
    if (!session) return undefined;
    const account = await this.accounts.findById(session.accountId);
    if (
      !account ||
      account.sessionVersion !== session.sessionVersion ||
      account.passwordRenewalRequired ||
      account.deletionStartedAt ||
      (account.deletionDueAt && account.deletionDueAt <= new Date())
    )
      return undefined;
    return { session, verified: account.verifiedAt !== null };
  }

  async signOut(token: string, csrfToken: string): Promise<boolean> {
    const resolved = await this.read(token);
    if (!resolved || !this.sessions.matchesCsrf(resolved.session, csrfToken))
      return false;
    await this.sessions.revoke(token);
    return true;
  }
}
