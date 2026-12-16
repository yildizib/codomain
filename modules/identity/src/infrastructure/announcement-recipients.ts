import {
  And,
  Between,
  In,
  IsNull,
  MoreThan,
  Not,
  type EntityManager,
  type FindOptionsWhere,
} from "typeorm";
import {
  passwordAccount,
  signInActivity,
  type PasswordAccountRow,
} from "./account-schema.js";
import { isOwnerSuspended } from "./site-owner.js";

export async function listAnnouncementCandidates(
  manager: EntityManager,
  filter: {
    accounts?: string[] | undefined;
    emails?: string[] | undefined;
    languages?: PasswordAccountRow["language"][] | undefined;
    registered?: { from: string; through: string } | undefined;
  },
  now: Date,
  after?: string,
) {
  const base: FindOptionsWhere<PasswordAccountRow> = {
    verifiedAt: Not(IsNull()),
    deletionStartedAt: IsNull(),
    ...(after && { id: MoreThan(after) }),
    ...(filter.languages && { language: In(filter.languages) }),
    ...(filter.registered && {
      acceptedAt: Between(
        new Date(filter.registered.from),
        new Date(filter.registered.through),
      ),
    }),
  };
  const where: FindOptionsWhere<PasswordAccountRow>[] = filter.emails
    ? [
        {
          ...base,
          email: In(filter.emails.map((email) => email.toLowerCase())),
        },
      ]
    : [];
  if (filter.accounts) {
    where.push({
      ...base,
      id: after
        ? And(In(filter.accounts), MoreThan(after))
        : In(filter.accounts),
    });
  }
  const rows = await manager.getRepository(passwordAccount).find({
    where: where.length ? where : base,
    select: {
      id: true,
      email: true,
      language: true,
      deletionDueAt: true,
      suspendedAt: true,
      suspensionEndsAt: true,
      suspensionCleanupPending: true,
    },
    order: { id: "ASC" },
    take: 100,
  });
  return rows.map((owner) => ({
    accountId: owner.id,
    email: owner.email,
    language: owner.language,
    status: owner.deletionDueAt
      ? ("pending-deletion" as const)
      : isOwnerSuspended(owner, now)
        ? ("suspended" as const)
        : ("active" as const),
  }));
}

export async function lastAnnouncementSignIn(
  manager: EntityManager,
  accountId: string,
) {
  const record = await manager.getRepository(signInActivity).findOne({
    where: { accountId, outcome: "success" },
    select: { recordedAt: true },
    order: { recordedAt: "DESC" },
  });
  return record?.recordedAt;
}
