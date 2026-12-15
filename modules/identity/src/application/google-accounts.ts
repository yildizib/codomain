import {
  acceptedCurrentPolicies,
  type AccountLanguage,
  type PolicyVersions,
} from "../domain/password-account.js";
import type { PanelAccount } from "./panel-authentication.js";

export interface GoogleIdentity {
  subject: string;
  email: string;
}

export interface GoogleRegistration {
  language: AccountLanguage;
  policies: PolicyVersions;
}

export interface GoogleAccountStore {
  findByGoogleSubject(subject: string): Promise<PanelAccount | null>;
  createGoogleAccount(
    identity: GoogleIdentity,
    registration: GoogleRegistration,
    acceptedAt: Date,
  ): Promise<PanelAccount | null>;
  linkGoogleAccount(
    identity: GoogleIdentity,
    accountId: string,
    expectedVersion: number,
  ): Promise<boolean>;
}

export class GoogleAccounts {
  constructor(
    private readonly accounts: GoogleAccountStore,
    private readonly currentPolicies: PolicyVersions,
    private readonly now: () => Date,
  ) {}

  async resolve(identity: GoogleIdentity, registration?: GoogleRegistration) {
    const account = await this.accounts.findByGoogleSubject(identity.subject);
    if (account?.verifiedAt) return { status: "existing", account } as const;
    if (
      !registration ||
      !acceptedCurrentPolicies(registration.policies, this.currentPolicies)
    ) {
      return { status: "ownership-or-registration-required" } as const;
    }
    const created = await this.accounts.createGoogleAccount(
      identity,
      registration,
      this.now(),
    );
    return created
      ? ({ status: "created", account: created } as const)
      : ({ status: "ownership-or-registration-required" } as const);
  }

  async link(identity: GoogleIdentity, owner: PanelAccount) {
    if (!owner.verifiedAt) return false;
    return this.accounts.linkGoogleAccount(
      identity,
      owner.id,
      owner.sessionVersion,
    );
  }
}
