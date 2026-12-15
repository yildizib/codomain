export type AccountLanguage = "en" | "tr";
export type AccountLinkPurpose = "verify-email" | "reset-password";

export interface PolicyVersions {
  terms: string;
  privacy: string;
}

export function normalizeAccountEmail(email: string): string | undefined {
  const normalized = email.trim().toLowerCase();
  if (
    normalized.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(normalized)
  ) {
    return normalized;
  }
}

export function meetsPasswordPolicy(password: string): boolean {
  return (
    [...password].length >= 8 &&
    /\p{L}/u.test(password) &&
    /\p{Nd}/u.test(password)
  );
}

export function acceptedCurrentPolicies(
  accepted: PolicyVersions,
  current: PolicyVersions,
): boolean {
  return (
    accepted.terms === current.terms && accepted.privacy === current.privacy
  );
}

export function accountLinkExpiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + 15 * 60_000);
}

export function passwordBackoffSeconds(consecutiveFailures: number): number {
  if (consecutiveFailures < 5) return 0;
  return [60, 300, 900, 1800][Math.min(consecutiveFailures - 5, 3)] ?? 1800;
}
