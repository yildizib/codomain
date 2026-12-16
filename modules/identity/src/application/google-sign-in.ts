import type {
  GoogleAccounts,
  GoogleIdentity,
  GoogleRegistration,
} from "./google-accounts.js";
import type { PanelAccount } from "./panel-authentication.js";

export type GoogleIntent =
  | { kind: "login"; remember: boolean }
  | { kind: "register"; registration: GoogleRegistration; remember: boolean }
  | { kind: "link"; ownerId: string; credentialVersion: number };

export interface GoogleRedirect {
  verifier: string;
  nonce: string;
  intent: GoogleIntent;
}

export interface GoogleRedirects {
  remember(
    state: string,
    browser: string,
    redirect: GoogleRedirect,
  ): Promise<void>;
  take(state: string, browser: string): Promise<GoogleRedirect | undefined>;
}

interface OpenId {
  start(): { url: string; state: string; verifier: string; nonce: string };
  exchange(
    code: string,
    verifier: string,
    nonce: string,
  ): Promise<GoogleIdentity | undefined>;
}

export class GoogleSignIn {
  constructor(
    private readonly provider: OpenId,
    private readonly redirects: GoogleRedirects,
    private readonly accounts: GoogleAccounts,
    private readonly browserToken: () => string,
  ) {}

  async begin(intent: GoogleIntent) {
    const { url, state, verifier, nonce } = this.provider.start();
    const browser = this.browserToken();
    await this.redirects.remember(state, browser, { verifier, nonce, intent });
    return { url, browser };
  }

  async finish(
    state: string,
    browser: string,
    code: string,
    currentOwner?: PanelAccount,
    allowRegistration?: () => Promise<boolean>,
  ) {
    const redirect = await this.redirects.take(state, browser);
    if (!redirect) return { status: "invalid-redirect" } as const;
    const { verifier, nonce, intent } = redirect;
    if (
      intent.kind === "link" &&
      (currentOwner?.id !== intent.ownerId ||
        currentOwner.sessionVersion !== intent.credentialVersion)
    ) {
      return { status: "invalid-redirect" } as const;
    }
    const identity = await this.provider.exchange(code, verifier, nonce);
    if (!identity) return { status: "invalid-redirect" } as const;
    if (intent.kind === "link") {
      return currentOwner && (await this.accounts.link(identity, currentOwner))
        ? ({ status: "linked" } as const)
        : ({ status: "invalid-redirect" } as const);
    }
    if (
      intent.kind === "register" &&
      allowRegistration &&
      !(await allowRegistration())
    )
      return { status: "invalid-redirect" } as const;
    const access = await this.accounts.resolve(
      identity,
      intent.kind === "register" ? intent.registration : undefined,
    );
    return { ...access, remember: intent.remember };
  }
}
