import type { AdminAuditQuery } from "@codomain/contracts/admin";
import {
  lockActiveAdmin,
  readAdminEmails,
} from "@codomain/identity/composition";
import {
  listAdminAudit,
  type createLocalDataSource,
} from "@codomain/operations/composition";
import { decodeAdminCursor, encodeAdminCursor } from "./admin-cursor.js";

type Database = ReturnType<typeof createLocalDataSource>;
type Actor = Parameters<typeof lockActiveAdmin>[1];
const defaultPageSize = 25;
const identifier =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const scopes = new Set(["platform", "account", "site", "version"]);
// Only these families store before/after values that are plain limits or states.
// Other families (mail, SMTP, restore, recovery) can carry configuration or
// secrets in those fields, so only their reason is shown.
const valueFamilies = [
  "limit.",
  "export.restriction.",
  "account.suspension.",
  "site.suspension.",
  "traffic.",
];

function text(value: unknown) {
  return typeof value === "string" && value ? value : null;
}
function id(value: unknown) {
  return typeof value === "string" && identifier.test(value) ? value : null;
}

export function readAdminAuditPage(
  database: Database,
  actor: Actor,
  query: AdminAuditQuery,
) {
  return database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
    const cursor = decodeAdminCursor(query.cursor);
    if (cursor === "invalid") return "invalid";
    const page = await listAdminAudit(manager, {
      ...(query.action && { action: query.action }),
      ...(cursor && { cursor: { occurredAt: cursor.at, id: cursor.id } }),
      limit: query.limit ?? defaultPageSize,
    });
    const emails = await readAdminEmails(
      manager,
      page.entries.map(({ actor: who }) => who),
    );
    return {
      entries: page.entries.map((row) => {
        const details: Record<string, unknown> = row.details ?? {};
        const showValues = valueFamilies.some((family) =>
          row.action.startsWith(family),
        );
        const scope =
          typeof details["scope"] === "string" && scopes.has(details["scope"])
            ? (details["scope"] as "platform" | "account" | "site" | "version")
            : null;
        return {
          id: row.id,
          occurredAt: row.occurredAt.toISOString(),
          actor: emails.get(row.actor) ?? row.actor,
          action: row.action,
          target: scope
            ? {
                scope,
                accountId: id(details["accountId"]),
                siteId: id(details["siteId"]),
              }
            : null,
          outcome: row.outcome,
          reason: text(details["reason"]),
          previous: showValues ? text(details["previous"]) : null,
          next: showValues ? text(details["next"]) : null,
        };
      }),
      nextCursor: page.next
        ? encodeAdminCursor({ at: page.next.occurredAt, id: page.next.id })
        : null,
    };
  });
}
