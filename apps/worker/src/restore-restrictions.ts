import { saveOwnerSuspension } from "@codomain/identity/composition";
import {
  lockSiteForSuspension,
  saveAdministratorSiteDeletion,
  saveSiteSuspension,
} from "@codomain/sites/composition";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

function parseRestrictionDate(value: unknown) {
  if (value === null) return null;
  if (typeof value !== "string")
    throw new Error("Invalid protected restriction date.");
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    throw new Error("Invalid protected restriction date.");
  }
  return date;
}

export async function reconcileRestoredRestrictions(
  manager: Parameters<typeof saveOwnerSuspension>[0],
  records: readonly { data: Readonly<Record<string, unknown>> }[],
) {
  const latest = new Map<
    string,
    {
      at: number;
      sequence: bigint;
      accountId: string;
      siteId: string | null;
      kind: "suspension" | "administrator-site-deletion";
      start: Date | null;
      end: Date | null;
    }
  >();
  for (const { data } of records) {
    const { kind, sequence, accountId, siteId } = data;
    if (kind !== "suspension" && kind !== "administrator-site-deletion")
      continue;
    if (
      typeof sequence !== "string" ||
      !/^[1-9]\d{0,18}$/.test(sequence) ||
      typeof accountId !== "string" ||
      !uuid.test(accountId) ||
      (siteId !== null && (typeof siteId !== "string" || !uuid.test(siteId))) ||
      (kind === "administrator-site-deletion" && siteId === null)
    ) {
      throw new Error("Invalid protected account or site restriction.");
    }
    const order = BigInt(sequence);
    const at = parseRestrictionDate(data.at)?.getTime();
    if (at === undefined)
      throw new Error("Missing protected restriction time.");
    const start =
      kind === "suspension" ? parseRestrictionDate(data.suspendedAt) : null;
    const end = parseRestrictionDate(
      kind === "suspension" ? data.endsAt : data.dueAt,
    );
    if (kind === "suspension" && end && (!start || end <= start)) {
      throw new Error("Invalid protected suspension interval.");
    }
    const key = `${kind}:${siteId ?? accountId}`;
    const previous = latest.get(key);
    if (
      previous &&
      (previous.accountId !== accountId ||
        (previous.at === at && previous.sequence === order))
    ) {
      throw new Error("Conflicting protected account or site restrictions.");
    }
    if (
      !previous ||
      previous.at < at ||
      (previous.at === at && previous.sequence < order)
    ) {
      latest.set(key, {
        at,
        sequence: order,
        accountId,
        siteId,
        kind,
        start,
        end,
      });
    }
  }

  for (const { accountId, siteId, kind, start, end } of latest.values()) {
    if (siteId === null) {
      await saveOwnerSuspension(manager, accountId, start, end);
      continue;
    }
    if (!(await lockSiteForSuspension(manager, accountId, siteId))) continue;
    if (kind === "suspension")
      await saveSiteSuspension(manager, siteId, start, end);
    else await saveAdministratorSiteDeletion(manager, siteId, end);
  }
}
