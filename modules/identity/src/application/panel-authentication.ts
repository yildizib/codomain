import { normalizeAccountEmail } from "../domain/password-account.js";

export interface PanelAccount {
  id: string;
  passwordHash: string;
  verifiedAt: Date | null;
  sessionVersion: number;
}

export interface PanelAccountLookup {
  findByEmail(email: string): Promise<PanelAccount | null>;
  findById(id: string): Promise<PanelAccount | null>;
}

export interface PasswordAttemptTracker {
  retryAfter(ip: string, email: string | undefined): Promise<number>;
  failed(ip: string, email: string | undefined): Promise<number>;
  succeeded(email: string): Promise<void>;
}

export interface PanelSessionRecord {
  accountId: string;
  sessionVersion: number;
  csrfDigest: string;
  expiresAt: number;
}

export interface PanelSessions {
  issue(
    accountId: string,
    sessionVersion: number,
  ): Promise<{ token: string; csrfToken: string }>;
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

  async signIn(rawEmail: string, password: string, ip: string) {
    const email = normalizeAccountEmail(rawEmail);
    const cooldown = await this.attempts.retryAfter(ip, email);
    if (cooldown > 0)
      return { status: "rate-limited", retryAfter: cooldown } as const;
    const account = email ? await this.accounts.findByEmail(email) : null;
    const matched = await this.verifyPassword(password, account?.passwordHash);
    if (!matched || !account || !email) {
      const retryAfter = await this.attempts.failed(ip, email);
      return retryAfter > 0
        ? ({ status: "rate-limited", retryAfter } as const)
        : ({ status: "invalid-credentials" } as const);
    }
    await this.attempts.succeeded(email);
    return {
      status: "signed-in",
      verified: account.verifiedAt !== null,
      ...(await this.sessions.issue(account.id, account.sessionVersion)),
    } as const;
  }

  async read(token: string) {
    const session = await this.sessions.read(token);
    if (!session) return undefined;
    const account = await this.accounts.findById(session.accountId);
    if (!account || account.sessionVersion !== session.sessionVersion)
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
