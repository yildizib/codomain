import {
  beginLoginOtp,
  verifyLoginOtp,
  type LoginOtp,
} from "../domain/login-otp.js";
import {
  meetsPasswordPolicy,
  normalizeAccountEmail,
  type AccountLanguage,
} from "../domain/password-account.js";
import { recoveryCodeCount } from "../domain/admin-setup.js";
import type { LoginOtpSecurity } from "./login-challenges.js";
import type { PasswordIdentitySecurity } from "./password-identity.js";

export interface AdminSetupDraft {
  id: string;
  email: string;
  language: AccountLanguage;
  passwordHash: string;
  smtpEnvelope: string;
  codeDigest: string;
  otp: LoginOtp;
}

type DraftDecision =
  | { status: "rejected"; otp: LoginOtp }
  | { status: "unavailable" | "ended" }
  | { status: "verified"; recoveryDigests: string[] };

export interface AdminSetupStore {
  canPrepare(grantDigest: string, now: number): Promise<boolean>;
  stage(
    grantDigest: string,
    draft: AdminSetupDraft,
    clock: () => number,
  ): Promise<boolean>;
  finish(
    grantDigest: string,
    clock: () => number,
    decide: (draft: AdminSetupDraft, now: number) => DraftDecision,
  ): Promise<boolean>;
}

type SetupSecurity = Pick<
  PasswordIdentitySecurity,
  "hashPassword" | "newLinkToken" | "digestLinkToken"
>;

export interface SetupMail<Settings> {
  test(
    settings: Settings,
    email: string,
    language: AccountLanguage,
  ): Promise<boolean>;
  deliverCode(
    settings: Settings,
    email: string,
    language: AccountLanguage,
    code: string,
  ): Promise<boolean>;
  seal(settings: Settings): string;
}

export class AdminSetup<Settings> {
  constructor(
    private readonly store: AdminSetupStore,
    private readonly security: SetupSecurity,
    private readonly otp: LoginOtpSecurity,
    private readonly mail: SetupMail<Settings>,
    private readonly clock: () => number = Date.now,
  ) {}

  async prepare(
    grant: string,
    input: {
      email: string;
      language: AccountLanguage;
      password: string;
      smtp: Settings;
    },
  ) {
    const digest = this.security.digestLinkToken(grant);
    const email = normalizeAccountEmail(input.email);
    if (!email || !meetsPasswordPolicy(input.password)) return "invalid-input";
    if (!digest || !(await this.store.canPrepare(digest, this.clock())))
      return "setup-unavailable";
    const envelope = this.mail.seal(input.smtp);
    const passwordHash = await this.security.hashPassword(input.password);
    if (!(await this.mail.test(input.smtp, email, input.language)))
      return "smtp-test-failed";
    const id = this.otp.newId();
    const code = this.otp.newCode();
    const now = this.clock();
    const staged = await this.store.stage(
      digest,
      {
        id,
        email,
        language: input.language,
        passwordHash,
        smtpEnvelope: envelope,
        codeDigest: this.otp.digest(id, code),
        otp: beginLoginOtp(now),
      },
      this.clock,
    );
    if (!staged) return "setup-unavailable";
    const delivered = await this.mail.deliverCode(
      input.smtp,
      email,
      input.language,
      code,
    );
    return delivered ? "code-sent" : "code-delivery-failed";
  }

  async finish(grant: string, code: string): Promise<string[] | undefined> {
    const digest = this.security.digestLinkToken(grant);
    if (!digest || !/^\d{6}$/.test(code)) return undefined;
    const recovery = Array.from({ length: recoveryCodeCount }, () =>
      this.security.newLinkToken(),
    );
    const completed = await this.store.finish(
      digest,
      this.clock,
      (draft, now) => {
        const sameCode = this.otp.matches(
          draft.codeDigest,
          this.otp.digest(draft.id, code),
        );
        const result = verifyLoginOtp(draft.otp, sameCode, now);
        if (result.status === "verified") {
          return {
            status: "verified",
            recoveryDigests: recovery.map(({ digest }) => digest),
          };
        }
        if (result.status === "rejected")
          return { status: "rejected", otp: result.challenge };
        if (result.status === "ended") return { status: "ended" };
        return { status: "unavailable" };
      },
    );
    return completed ? recovery.map(({ secret }) => secret) : undefined;
  }
}
