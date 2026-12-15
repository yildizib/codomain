import {
  acceptedCurrentPolicies,
  accountLinkExpiry,
  meetsPasswordPolicy,
  normalizeAccountEmail,
  type AccountLanguage,
  type AccountLinkPurpose,
  type PolicyVersions,
} from "../domain/password-account.js";

export interface NewPasswordAccount {
  id: string;
  email: string;
  passwordHash: string;
  language: AccountLanguage;
  policies: PolicyVersions;
  acceptedAt: Date;
}

export interface PendingAccountLink {
  purpose: AccountLinkPurpose;
  digest: string;
  secret: string;
  issuedAt: Date;
  expiresAt: Date;
}

export interface PasswordAccountStore {
  register(
    account: NewPasswordAccount,
    link: PendingAccountLink,
  ): Promise<boolean>;
  replaceLink(email: string, link: PendingAccountLink): Promise<void>;
  verifyEmail(digest: string, now: () => Date): Promise<boolean>;
  resetPassword(
    digest: string,
    passwordHash: string,
    now: () => Date,
  ): Promise<string | undefined>;
}

export interface PasswordIdentitySecurity {
  newAccountId(): string;
  hashPassword(password: string): Promise<string>;
  newLinkToken(): { secret: string; digest: string };
  digestLinkToken(secret: string): string | undefined;
}

export type AccountLinkRateAction = "register" | AccountLinkPurpose;

export interface AccountLinkRateLimiter {
  // The adapter admits and counts both dimensions atomically against configured limits.
  admit(
    request:
      | { action: "register"; ip: string }
      | { action: AccountLinkPurpose; ip: string; email?: string },
  ): Promise<{ allowed: true } | { allowed: false; retryAfter: number }>;
}

export class PasswordIdentity {
  constructor(
    private readonly accounts: PasswordAccountStore,
    private readonly security: PasswordIdentitySecurity,
    private readonly rateLimiter: AccountLinkRateLimiter,
    private readonly policies: PolicyVersions,
    private readonly now: () => Date,
  ) {}

  async register(
    input: {
      email: string;
      password: string;
      language: AccountLanguage;
      policies: PolicyVersions;
    },
    ip: string,
  ) {
    const access = await this.rateLimiter.admit({ action: "register", ip });
    if (!access.allowed)
      return { status: "rate-limited", retryAfter: access.retryAfter } as const;
    const email = normalizeAccountEmail(input.email);
    if (!email) return { status: "invalid-email" } as const;
    if (!meetsPasswordPolicy(input.password))
      return { status: "invalid-password" } as const;
    if (!acceptedCurrentPolicies(input.policies, this.policies)) {
      return { status: "policies-required" } as const;
    }
    const passwordHash = await this.security.hashPassword(input.password);
    const acceptedAt = this.now();
    const created = await this.accounts.register(
      {
        id: this.security.newAccountId(),
        email,
        passwordHash,
        language: input.language,
        policies: input.policies,
        acceptedAt,
      },
      this.issueLink("verify-email", acceptedAt),
    );
    return created
      ? ({ status: "registered" } as const)
      : ({ status: "invalid-email" } as const);
  }

  async requestLink(purpose: AccountLinkPurpose, rawEmail: string, ip: string) {
    const email = normalizeAccountEmail(rawEmail);
    const access = await this.rateLimiter.admit({
      action: purpose,
      ip,
      ...(email ? { email } : {}),
    });
    if (!access.allowed)
      return { status: "rate-limited", retryAfter: access.retryAfter } as const;
    if (email)
      await this.accounts.replaceLink(
        email,
        this.issueLink(purpose, this.now()),
      );
    return { status: "accepted" } as const;
  }

  async verifyEmail(secret: string): Promise<boolean> {
    const digest = this.security.digestLinkToken(secret);
    return digest ? this.accounts.verifyEmail(digest, this.now) : false;
  }

  async resetPassword(secret: string, password: string) {
    if (!meetsPasswordPolicy(password))
      return { status: "invalid-password" } as const;
    const digest = this.security.digestLinkToken(secret);
    if (!digest) return { status: "invalid-link" } as const;
    const passwordHash = await this.security.hashPassword(password);
    const accountId = await this.accounts.resetPassword(
      digest,
      passwordHash,
      this.now,
    );
    return accountId
      ? ({ status: "reset", accountId } as const)
      : ({ status: "invalid-link" } as const);
  }

  private issueLink(
    purpose: AccountLinkPurpose,
    now: Date,
  ): PendingAccountLink {
    return {
      purpose,
      ...this.security.newLinkToken(),
      issuedAt: now,
      expiresAt: accountLinkExpiry(now),
    };
  }
}
