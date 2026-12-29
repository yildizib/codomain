import type { AdminTrafficTopUp } from "@codomain/contracts/admin";
import {
  existsVerifiedOwner,
  lockActiveAdmin,
} from "@codomain/identity/composition";
import {
  findAdminAudit,
  recordAdminAudit,
  type createLocalDataSource,
} from "@codomain/operations/composition";
import { readSiteAccountId } from "@codomain/sites/composition";
import { grantTrafficTopUp } from "@codomain/usage/composition";

type Database = ReturnType<typeof createLocalDataSource>;
type Actor = Parameters<typeof lockActiveAdmin>[1];
type Result =
  | "unauthorized"
  | "not-found"
  | "conflict"
  | { status: "applied" | "replayed"; month: string; totalTopUpBytes: string };

function isDuplicate(error: unknown) {
  const code = (value: unknown) =>
    typeof value === "object" && value !== null && "code" in value
      ? value.code
      : undefined;
  return (
    code(error) === "23505" ||
    (typeof error === "object" &&
      error !== null &&
      "driverError" in error &&
      code(error.driverError) === "23505")
  );
}

// The request id is the audit row id, so a repeated or concurrent request is
// recognised by the primary key and the bytes are added at most once.
async function attempt(
  database: Database,
  actor: Actor,
  command: AdminTrafficTopUp,
  now: Date,
): Promise<Result> {
  return database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
    const { target } = command;
    if (!(await existsVerifiedOwner(manager, target.accountId)))
      return "not-found";
    if (
      target.scope === "site" &&
      (await readSiteAccountId(manager, target.siteId)) !== target.accountId
    )
      return "not-found";
    const ownerId = target.scope === "site" ? target.siteId : target.accountId;
    const month = now.toISOString().slice(0, 7);
    const earlier = await findAdminAudit(
      manager,
      command.requestId,
      actor.adminId,
    );
    if (earlier) {
      // The repeat may arrive after the month changed: compare with the month
      // that was recorded and report that one.
      const total = earlier.details?.next;
      const applied = /:(\d{4}-\d{2}):\d+$/.exec(earlier.action)?.[1];
      const action = `traffic.top-up.${target.scope}:${ownerId}:${applied}:${command.bytes}`;
      return applied && earlier.action === action && total
        ? { status: "replayed", month: applied, totalTopUpBytes: total }
        : "conflict";
    }
    const total = await grantTrafficTopUp(
      manager,
      { scope: target.scope, ownerId },
      BigInt(command.bytes),
      now,
      actor.adminId,
      (transaction, event) =>
        recordAdminAudit(
          transaction,
          {
            actor: event.actor,
            action: event.action,
            outcome: event.outcome,
            occurredAt: event.occurredAt,
            details: {
              accountId: target.accountId,
              ...(target.scope === "site" && { siteId: target.siteId }),
              scope: target.scope,
              reason: command.reason,
              next: event.totalTopUpBytes ?? "",
            },
          },
          command.requestId,
        ),
    );
    return { status: "applied", month, totalTopUpBytes: total.toString() };
  });
}

export async function grantAdminTrafficTopUp(
  database: Database,
  actor: Actor,
  command: AdminTrafficTopUp,
  now = new Date(),
): Promise<Result> {
  try {
    return await attempt(database, actor, command, now);
  } catch (error) {
    if (!isDuplicate(error)) throw error;
  }
  try {
    return await attempt(database, actor, command, now);
  } catch (error) {
    if (isDuplicate(error)) return "conflict";
    throw error;
  }
}
