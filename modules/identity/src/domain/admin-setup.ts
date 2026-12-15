export const bootstrapLifetimeMs = 30 * 60_000;
export const recoveryCodeCount = 10;

export interface BootstrapState {
  tokenDigest: string | null;
  grantDigest: string | null;
  expiresAt: number;
  completed: boolean;
}

export function issueBootstrap(
  current: BootstrapState,
  tokenDigest: string,
  now: number,
): BootstrapState | undefined {
  if (current.completed) return undefined;
  if (current.grantDigest && now < current.expiresAt) return undefined;
  return {
    tokenDigest,
    grantDigest: null,
    expiresAt: now + bootstrapLifetimeMs,
    completed: false,
  };
}

export function exchangeBootstrap(
  current: BootstrapState,
  tokenDigest: string,
  grantDigest: string,
  now: number,
): BootstrapState | undefined {
  if (
    current.completed ||
    now >= current.expiresAt ||
    current.tokenDigest !== tokenDigest
  ) {
    return undefined;
  }
  return { ...current, tokenDigest: null, grantDigest };
}

export function hasSetupGrant(
  current: BootstrapState,
  grantDigest: string,
  now: number,
): boolean {
  return (
    !current.completed &&
    now < current.expiresAt &&
    current.grantDigest === grantDigest
  );
}
