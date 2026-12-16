import type { LoginChallenges, LoginDetails } from "./login-challenges.js";
import type {
  PanelAccount,
  PanelAccountLookup,
} from "./panel-authentication.js";

export interface SessionSummary {
  id: string;
  expiresAt: number;
  lastActivityAt: number;
  device: string | null;
  browser: string | null;
  ip: string | null;
}

type Admission =
  | { status: "issued"; token: string; csrfToken: string; lifetime: number }
  | { status: "session-limit"; sessions: SessionSummary[] };

export interface LoginAdmissions {
  save(details: LoginDetails): Promise<string>;
  read(token: string): Promise<LoginDetails | undefined>;
  take(token: string): Promise<LoginDetails | undefined>;
}

export class CustomerLogin {
  constructor(
    private readonly accounts: PanelAccountLookup,
    private readonly challenges: LoginChallenges,
    private readonly admissions: LoginAdmissions,
    private readonly admit: (
      details: LoginDetails,
      replacement?: string,
    ) => Promise<Admission>,
    private readonly recordOtpFailure: (details: LoginDetails) => Promise<void>,
  ) {}

  async begin(
    account: PanelAccount,
    request: Omit<LoginDetails, "accountId" | "credentialVersion">,
  ) {
    if (account.passwordRenewalRequired)
      return { status: "invalid-admission" } as const;
    const details = {
      ...request,
      accountId: account.id,
      credentialVersion: account.sessionVersion,
    };
    if (account.loginOtpEnabled) {
      return {
        status: "otp-required",
        ...(await this.challenges.begin(details)),
      } as const;
    }
    return this.complete(details);
  }

  async submitCode(id: string, code: string) {
    const outcome = await this.challenges.verify(id, code);
    if (outcome?.status === "rejected" || outcome?.status === "ended") {
      await this.recordOtpFailure(outcome.details);
    }
    if (outcome?.status !== "verified")
      return { status: "invalid-code" } as const;
    return this.complete(outcome.details);
  }

  async replace(token: string, replacement: string) {
    const details = await this.admissions.take(token);
    return details
      ? this.complete(details, replacement)
      : ({ status: "invalid-admission" } as const);
  }

  async pending(token: string) {
    const details = await this.admissions.read(token);
    if (!details) return undefined;
    const account = await this.accounts.findById(details.accountId);
    return account?.sessionVersion === details.credentialVersion
      ? account
      : undefined;
  }

  private async complete(details: LoginDetails, replacement?: string) {
    const account = await this.accounts.findById(details.accountId);
    if (
      !account ||
      account.passwordRenewalRequired ||
      account.sessionVersion !== details.credentialVersion
    ) {
      return { status: "invalid-admission" } as const;
    }
    const admitted = await this.admit(details, replacement);
    if (admitted.status === "session-limit") {
      if (!account.verifiedAt || replacement) {
        return { status: "invalid-admission" } as const;
      }
      const grant = await this.admissions.save(details);
      return { ...admitted, grant };
    }
    return { ...admitted, verified: account.verifiedAt !== null };
  }
}
