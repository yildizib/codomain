import {
  ILike,
  In,
  IsNull,
  LessThan,
  LessThanOrEqual,
  MoreThan,
  Not,
  type EntityManager,
  type FindOptionsWhere,
} from "typeorm";
import { adminAccount } from "./admin-schema.js";
import { passwordAccount, type PasswordAccountRow } from "./account-schema.js";
import { isOwnerSuspended } from "./site-owner.js";

export type AdminCustomerState =
  "active" | "suspended" | "pending-deletion" | "unverified";

export interface AdminCustomerCursor {
  createdAt: Date;
  id: string;
}

export interface AdminCustomerSummary {
  id: string;
  email: string;
  createdAt: Date;
  state: AdminCustomerState;
}

export interface AdminCustomerQuery {
  search?: string;
  state?: AdminCustomerState;
  cursor?: AdminCustomerCursor;
  limit: number;
}

type Where = FindOptionsWhere<PasswordAccountRow>;

export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function summary(row: PasswordAccountRow, now: Date): AdminCustomerSummary {
  const state: AdminCustomerState = row.deletionDueAt
    ? "pending-deletion"
    : !row.verifiedAt
      ? "unverified"
      : isOwnerSuspended(row, now)
        ? "suspended"
        : "active";
  return { id: row.id, email: row.email, createdAt: row.acceptedAt, state };
}

function stateClauses(
  state: AdminCustomerState | undefined,
  now: Date,
): Where[] {
  if (!state) return [{}];
  if (state === "pending-deletion") return [{ deletionDueAt: Not(IsNull()) }];
  const live: Where = { deletionDueAt: IsNull() };
  if (state === "unverified") return [{ ...live, verifiedAt: IsNull() }];
  const verified: Where = { ...live, verifiedAt: Not(IsNull()) };
  return state === "suspended"
    ? [
        { ...verified, suspensionCleanupPending: true },
        { ...verified, suspendedAt: Not(IsNull()), suspensionEndsAt: IsNull() },
        {
          ...verified,
          suspendedAt: Not(IsNull()),
          suspensionEndsAt: MoreThan(now),
        },
      ]
    : [
        { ...verified, suspensionCleanupPending: false, suspendedAt: IsNull() },
        {
          ...verified,
          suspensionCleanupPending: false,
          suspensionEndsAt: LessThanOrEqual(now),
        },
      ];
}

function cursorClauses(cursor: AdminCustomerCursor | undefined): Where[] {
  return cursor
    ? [
        { acceptedAt: LessThan(cursor.createdAt) },
        { acceptedAt: cursor.createdAt, id: LessThan(cursor.id) },
      ]
    : [{}];
}

export async function listAdminCustomers(
  manager: EntityManager,
  query: AdminCustomerQuery,
  now: Date,
) {
  const search: Where = query.search
    ? { email: ILike(`%${escapeLike(query.search)}%`) }
    : {};
  const where = stateClauses(query.state, now).flatMap((state) =>
    cursorClauses(query.cursor).map((cursor) => ({
      ...search,
      ...state,
      ...cursor,
    })),
  );
  const rows = await manager.getRepository(passwordAccount).find({
    where,
    order: { acceptedAt: "DESC", id: "DESC" },
    take: query.limit + 1,
  });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    customers: page.map((row) => summary(row, now)),
    next:
      rows.length > query.limit && last
        ? { createdAt: last.acceptedAt, id: last.id }
        : null,
  };
}

export async function readAdminCustomer(
  manager: EntityManager,
  accountId: string,
  now: Date,
) {
  const row = await manager
    .getRepository(passwordAccount)
    .findOne({ where: { id: accountId } });
  return row ? summary(row, now) : undefined;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function readAdminEmails(
  manager: EntityManager,
  actors: readonly string[],
) {
  const ids = [...new Set(actors.filter((actor) => uuid.test(actor)))];
  if (ids.length === 0) return new Map<string, string>();
  const rows = await manager.getRepository(adminAccount).find({
    where: { id: In(ids) },
    select: { id: true, email: true },
  });
  return new Map(rows.map((row) => [row.id, row.email]));
}
