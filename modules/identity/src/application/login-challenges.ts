import {
  beginLoginOtp,
  resendLoginOtp,
  verifyLoginOtp,
  type LoginOtp,
} from "../domain/login-otp.js";

export interface LoginDetails {
  accountId: string;
  credentialVersion: number;
  remember: boolean;
  method: "password" | "google";
  ip: string;
  browser: string;
  device: string;
  deviceKey: string;
}

export interface LoginChallenge {
  details: LoginDetails;
  codeDigest: string;
  otp: LoginOtp;
  ownerAction?: OwnerActionProof;
}

export type OwnerActionPurpose =
  "schedule-deletion" | "cancel-deletion" | "export";

export interface OwnerActionProof {
  purpose: OwnerActionPurpose;
  sessionDigest: string;
  consumed?: boolean;
}

export type LoginChallengeChange<Result> =
  | { result: Result; action: "keep" | "delete" }
  | { result: Result; action: "replace"; next: LoginChallenge; code?: string };

export interface LoginChallengeStore {
  start(id: string, challenge: LoginChallenge, code: string): Promise<void>;
  change<Result>(
    id: string,
    decide: (challenge: LoginChallenge) => LoginChallengeChange<Result>,
  ): Promise<Result | undefined>;
}

export interface LoginOtpSecurity {
  newId(): string;
  newCode(): string;
  digest(id: string, code: string): string;
  matches(expected: string, actual: string): boolean;
}

export class LoginChallenges {
  constructor(
    private readonly store: LoginChallengeStore,
    private readonly security: LoginOtpSecurity,
    private readonly now: () => number,
  ) {}

  async begin(details: LoginDetails) {
    const id = this.security.newId();
    const code = this.security.newCode();
    const otp = beginLoginOtp(this.now());
    await this.store.start(
      id,
      { details, otp, codeDigest: this.security.digest(id, code) },
      code,
    );
    return { id, expiresAt: otp.codeExpiresAt, resendAt: otp.resendAt };
  }

  async resend(id: string) {
    return this.store.change<ReturnType<typeof resendLoginOtp>>(
      id,
      (current) => {
        const result = resendLoginOtp(current.otp, this.now());
        if (result.status !== "resend") return { result, action: "keep" };
        let code = this.security.newCode();
        while (
          this.security.matches(
            current.codeDigest,
            this.security.digest(id, code),
          )
        ) {
          code = this.security.newCode();
        }
        return {
          result,
          action: "replace",
          next: {
            ...current,
            otp: result.challenge,
            codeDigest: this.security.digest(id, code),
          },
          code,
        };
      },
    );
  }

  async verify(id: string, code: string) {
    type Outcome =
      | Exclude<
          ReturnType<typeof verifyLoginOtp>,
          { status: "verified" | "ended" | "rejected" }
        >
      | { status: "ended" | "rejected"; details: LoginDetails }
      | { status: "verified"; details: LoginDetails };
    return this.store.change<Outcome>(id, (current) => {
      const matches = this.security.matches(
        current.codeDigest,
        this.security.digest(id, code),
      );
      const result = verifyLoginOtp(current.otp, matches, this.now());
      switch (result.status) {
        case "verified":
          return {
            action: "delete",
            result: { status: "verified", details: current.details } as const,
          };
        case "ended":
          return {
            action: "delete",
            result: { status: "ended", details: current.details },
          };
        case "expired":
          return { action: "delete", result };
        case "rejected":
          return {
            action: "replace",
            next: { ...current, otp: result.challenge },
            result: { status: "rejected", details: current.details },
          };
      }
    });
  }
}
