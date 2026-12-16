import { discardSiteDraftLease } from "@codomain/content/composition";
import {
  deactivateOwnedMcpCredentials,
  restoreOwnerDeletionState,
} from "@codomain/identity/composition";
import { hasArchivedOwnerDeletion } from "@codomain/operations/composition";
import { clearLiveSelection } from "@codomain/publishing/composition";
import { takeOwnedSitesOffline } from "@codomain/sites/composition";
import { purgeOwnerAccount } from "./site-deletion.js";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const prefix = "owner-deletion-";

function parseDate(value: unknown) {
  if (typeof value !== "string")
    throw new Error("Invalid protected account deletion date.");
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    throw new Error("Invalid protected account deletion date.");
  }
  return date;
}

export async function reconcileRestoredOwnerDeletions(
  manager: Parameters<typeof restoreOwnerDeletionState>[0],
  records: readonly { name: string; data: Readonly<Record<string, unknown>> }[],
) {
  const latest = new Map<
    string,
    {
      id: string;
      sequence: bigint;
      state: "scheduled" | "cancelled" | "permanent";
      at: Date;
      dueAt: Date | null;
      administrator: boolean;
    }
  >();
  for (const { name, data } of records) {
    if (data.kind !== "owner-deletion") continue;
    const id = name.slice(prefix.length, -".json".length);
    const { accountId, state, sequence, administrator } = data;
    if (
      !uuid.test(id) ||
      name !== `${prefix}${id}.json` ||
      typeof accountId !== "string" ||
      !uuid.test(accountId) ||
      (state !== "scheduled" &&
        state !== "cancelled" &&
        state !== "permanent") ||
      typeof sequence !== "string" ||
      !/^[1-9]\d{0,18}$/.test(sequence) ||
      (administrator !== undefined && administrator !== true)
    ) {
      throw new Error("Invalid protected account deletion.");
    }
    const at = parseDate(data.at);
    const dueAt = data.dueAt === null ? null : parseDate(data.dueAt);
    if (
      (state === "cancelled") !== (dueAt === null) ||
      (dueAt && state === "scheduled" && dueAt <= at) ||
      (dueAt && state === "permanent" && dueAt > at)
    ) {
      throw new Error("Invalid protected account deletion deadline.");
    }
    const order = BigInt(sequence);
    const previous = latest.get(accountId);
    const comparison = previous ? at.getTime() - previous.at.getTime() : 1;
    const follows =
      comparison > 0 ||
      (comparison === 0 && previous !== undefined && previous.sequence < order);
    if (
      previous &&
      ((comparison === 0 && previous.sequence === order) ||
        (previous.state === "permanent" && follows) ||
        (state === "permanent" && !follows))
    ) {
      throw new Error("Conflicting protected account deletion.");
    }
    if (follows) {
      latest.set(accountId, {
        id,
        sequence: order,
        state,
        at,
        dueAt,
        administrator: administrator === true,
      });
    }
  }

  for (const [accountId, { id, state, at, dueAt, administrator }] of latest) {
    const permanent = state === "permanent";
    if (!permanent && (await hasArchivedOwnerDeletion(manager, id))) continue;
    const exists = await restoreOwnerDeletionState(manager, accountId, {
      dueAt,
      startedAt: permanent ? at : null,
      administrator: state !== "cancelled" && administrator,
    });
    if (!exists) continue;
    if (permanent) {
      await purgeOwnerAccount(manager, accountId);
      continue;
    }
    await deactivateOwnedMcpCredentials(manager, accountId, at, async () => {});
    for (const siteId of await takeOwnedSitesOffline(manager, accountId)) {
      await discardSiteDraftLease(manager, siteId);
      await clearLiveSelection(manager, siteId);
    }
  }
}
