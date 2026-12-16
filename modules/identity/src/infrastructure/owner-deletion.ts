import { LessThanOrEqual, Not, IsNull, type EntityManager } from "typeorm";
import { passwordAccount } from "./account-schema.js";
import { mcpCredentialLimits, mcpCredentials } from "./mcp-credential.js";
import { savePanelSessionLimit } from "./panel-session-limit.js";

const ownerDeletionDelayMs = 7 * 24 * 60 * 60 * 1000;

export async function changeOwnerDeletion(
  transaction: EntityManager,
  owner: { id: string; sessionVersion: number },
  action: "schedule" | "cancel",
  clock: () => Date = () => new Date(),
  initiator: "owner" | "administrator" = "owner",
) {
  const accounts = transaction.getRepository(passwordAccount);
  const account = await accounts.findOne({
    where: {
      id: owner.id,
      sessionVersion: owner.sessionVersion,
      verifiedAt: Not(IsNull()),
    },
    select: {
      id: true,
      deletionDueAt: true,
      deletionStartedAt: true,
      administratorDeletion: true,
    },
    lock: { mode: "pessimistic_write" },
  });
  if (!account) return { status: "not-found" } as const;
  const at = clock();
  if (
    account.deletionStartedAt ||
    (account.deletionDueAt && account.deletionDueAt <= at)
  ) {
    return { status: "deadline-passed" } as const;
  }
  if (action === "schedule") {
    if (account.deletionDueAt)
      return {
        status: "already-pending",
        dueAt: account.deletionDueAt,
      } as const;
    const dueAt = new Date(at.getTime() + ownerDeletionDelayMs);
    await accounts.update(account.id, {
      deletionDueAt: dueAt,
      administratorDeletion: initiator === "administrator",
    });
    return { status: "scheduled", dueAt, at } as const;
  }
  if (!account.deletionDueAt) return { status: "not-pending" } as const;
  if (
    Boolean(account.administratorDeletion) !==
    (initiator === "administrator")
  )
    return { status: "wrong-initiator" } as const;
  await accounts.update(account.id, {
    deletionDueAt: null,
    administratorDeletion: false,
  });
  return { status: "cancelled", at } as const;
}

export async function startDueOwnerDeletions(
  manager: EntityManager,
  at: Date,
  recordPermanent: (
    transaction: EntityManager,
    change: {
      accountId: string;
      state: "permanent";
      dueAt: Date;
      occurredAt: Date;
    },
  ) => Promise<void>,
) {
  const due = {
    deletionDueAt: LessThanOrEqual(at),
    deletionStartedAt: IsNull(),
  };
  const candidates = await manager.getRepository(passwordAccount).find({
    where: due,
    select: { id: true },
    order: { deletionDueAt: "ASC", id: "ASC" },
    take: 20,
  });
  for (const { id } of candidates) {
    await manager.transaction(async (transaction) => {
      const accounts = transaction.getRepository(passwordAccount);
      const account = await accounts.findOne({
        where: { ...due, id },
        select: { id: true, deletionDueAt: true },
        lock: { mode: "pessimistic_write" },
      });
      if (!account?.deletionDueAt) return;
      await recordPermanent(transaction, {
        accountId: id,
        state: "permanent",
        dueAt: account.deletionDueAt,
        occurredAt: at,
      });
      await accounts.update(id, { deletionStartedAt: at });
    });
  }
}

export async function purgeOwnerIdentity(
  transaction: EntityManager,
  accountId: string,
  purgeAccountData: (tokenIds: string[]) => Promise<void>,
) {
  const accounts = transaction.getRepository(passwordAccount);
  const account = await accounts.findOne({
    where: { id: accountId },
    select: { id: true, deletionStartedAt: true },
    lock: { mode: "pessimistic_write" },
  });
  if (!account) return;
  if (!account.deletionStartedAt) {
    throw new Error(
      "Protected account does not have an irreversible deletion claim.",
    );
  }
  const credentials = await transaction.getRepository(mcpCredentials).find({
    where: { accountId },
    select: { id: true },
  });
  await purgeAccountData(credentials.map(({ id }) => id));
  await transaction
    .getRepository(mcpCredentialLimits)
    .delete({ scope: accountId });
  await savePanelSessionLimit(transaction, accountId, null);
  await accounts.delete(accountId);
}

export async function restoreOwnerDeletionState(
  manager: EntityManager,
  accountId: string,
  state: { dueAt: Date | null; startedAt: Date | null; administrator: boolean },
) {
  const accounts = manager.getRepository(passwordAccount);
  const account = await accounts.findOne({
    where: { id: accountId },
    select: { id: true, deletionStartedAt: true },
    lock: { mode: "pessimistic_write" },
  });
  if (!account) return false;
  if (account.deletionStartedAt && !state.startedAt) {
    throw new Error(
      "Protected evidence would undo a permanent account deletion.",
    );
  }
  await accounts.update(accountId, {
    deletionDueAt: state.dueAt,
    deletionStartedAt: state.startedAt,
    administratorDeletion: state.administrator,
  });
  return true;
}

export async function readOwnerExportProfile(
  manager: EntityManager,
  accountId: string,
  now: Date,
  lock?: "pessimistic_read" | "pessimistic_write",
) {
  const account = await manager.getRepository(passwordAccount).findOne({
    where: { id: accountId, verifiedAt: Not(IsNull()) },
    select: {
      id: true,
      email: true,
      language: true,
      acceptedAt: true,
      termsVersion: true,
      privacyVersion: true,
      verifiedAt: true,
      deletionDueAt: true,
      deletionStartedAt: true,
    },
    ...(lock && { lock: { mode: lock } }),
  });
  if (
    !account ||
    account.deletionStartedAt ||
    (account.deletionDueAt && account.deletionDueAt <= now)
  )
    return undefined;
  return {
    id: account.id,
    email: account.email,
    language: account.language,
    acceptedAt: account.acceptedAt,
    termsVersion: account.termsVersion,
    privacyVersion: account.privacyVersion,
    verifiedAt: account.verifiedAt,
    deletionDueAt: account.deletionDueAt,
  };
}
