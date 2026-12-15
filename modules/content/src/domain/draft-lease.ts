export const defaultDraftLeaseSeconds = 15 * 60;

export function readDraftLeaseSeconds(value: string | undefined): number {
  if (value === undefined) return defaultDraftLeaseSeconds;
  const seconds = Number(value);
  if (
    !/^[1-9]\d*$/.test(value) ||
    !Number.isSafeInteger(seconds) ||
    seconds > 2_147_483_647
  )
    throw new Error("Invalid draft lease inactivity timeout.");
  return seconds;
}

export interface DraftLeaseGuard {
  draftId: string;
  revision: number;
  leaseId: string;
  workSessionId: string;
}

export interface DraftLeaseState {
  id: string;
  workSessionId: string;
  tokenId: string;
  activityExpiresAt: Date;
  released: boolean;
  processingOperationId: string | null;
  processingExpiresAt: Date | null;
}

export function isDraftLeaseHeld(lease: DraftLeaseState, now: Date): boolean {
  return !lease.released && lease.activityExpiresAt > now;
}

export function isDraftLeaseProcessing(
  lease: DraftLeaseState,
  now: Date,
): boolean {
  return lease.processingExpiresAt !== null && lease.processingExpiresAt > now;
}

export function matchesDraftLease(
  draft: { id: string; revision: number },
  lease: DraftLeaseState,
  guard: DraftLeaseGuard,
  tokenId: string,
): boolean {
  return (
    draft.id === guard.draftId &&
    draft.revision === guard.revision &&
    lease.id === guard.leaseId &&
    lease.workSessionId === guard.workSessionId &&
    lease.tokenId === tokenId
  );
}

export function authorizesDraftWrite(
  draft: { id: string; revision: number },
  lease: DraftLeaseState,
  guard: DraftLeaseGuard,
  tokenId: string,
  now: Date,
  operationId?: string,
): boolean {
  if (!matchesDraftLease(draft, lease, guard, tokenId)) return false;

  if (operationId !== undefined)
    return (
      lease.processingOperationId === operationId &&
      isDraftLeaseProcessing(lease, now)
    );

  return isDraftLeaseHeld(lease, now) && !isDraftLeaseProcessing(lease, now);
}
