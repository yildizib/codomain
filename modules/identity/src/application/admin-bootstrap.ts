import {
  exchangeBootstrap,
  issueBootstrap,
  type BootstrapState,
} from "../domain/admin-setup.js";

export interface BootstrapStore {
  update(
    change: (current: BootstrapState) => BootstrapState | undefined,
    action: "bootstrap.issued" | "bootstrap.claimed",
  ): Promise<boolean>;
}

interface BootstrapSecurity {
  newLinkToken(): { secret: string; digest: string };
  digestLinkToken(secret: string): string | undefined;
}

export class AdminBootstrap {
  constructor(
    private readonly store: BootstrapStore,
    private readonly security: BootstrapSecurity,
    private readonly clock: () => number = Date.now,
  ) {}

  async issue(): Promise<string | undefined> {
    const token = this.security.newLinkToken();
    const changed = await this.store.update(
      (current) => issueBootstrap(current, token.digest, this.clock()),
      "bootstrap.issued",
    );
    return changed ? token.secret : undefined;
  }

  async claim(secret: string): Promise<string | undefined> {
    const digest = this.security.digestLinkToken(secret);
    if (!digest) return undefined;
    const grant = this.security.newLinkToken();
    const changed = await this.store.update(
      (current) =>
        exchangeBootstrap(current, digest, grant.digest, this.clock()),
      "bootstrap.claimed",
    );
    return changed ? grant.secret : undefined;
  }
}
