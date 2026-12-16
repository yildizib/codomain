import { randomUUID } from "node:crypto";
import { EntitySchema, IsNull, type EntityManager } from "typeorm";
import { appendRecoveryFile } from "./site-deletion-ledger.js";

interface SuspensionChange {
  accountId: string;
  siteId: string | null;
  suspendedAt: Date | null;
  endsAt: Date | null;
  occurredAt: Date;
  kind?:
    | "suspension"
    | "administrator-site-deletion"
    | "administrator-recovery-code-use"
    | "site-link-revocation"
    | "customer-session-revocation";
  sessionVersion?: number | null;
  passwordRenewalRequired?: boolean | null;
}

interface SuspensionEntry extends SuspensionChange {
  id: string;
  sequence: string;
  protectedAt: Date | null;
}

export const suspensionLedger = new EntitySchema<SuspensionEntry>({
  name: "SuspensionLedger",
  tableName: "operations_suspension_ledger",
  columns: {
    id: { type: "uuid", primary: true },
    sequence: { type: "bigint", generated: "increment", unique: true },
    accountId: { name: "account_id", type: "uuid" },
    siteId: { name: "site_id", type: "uuid", nullable: true },
    suspendedAt: { name: "suspended_at", type: "timestamptz", nullable: true },
    endsAt: { name: "ends_at", type: "timestamptz", nullable: true },
    occurredAt: { name: "occurred_at", type: "timestamptz" },
    protectedAt: { name: "protected_at", type: "timestamptz", nullable: true },
    kind: { type: "varchar", default: "'suspension'" },
    sessionVersion: {
      name: "session_version",
      type: "integer",
      nullable: true,
    },
    passwordRenewalRequired: {
      name: "password_renewal_required",
      type: "boolean",
      nullable: true,
    },
  },
});

export function recordAdministratorRecoveryCodeUse(
  manager: EntityManager,
  administratorId: string,
  codeId: string,
  occurredAt: Date,
) {
  return manager.getRepository(suspensionLedger).insert({
    id: codeId,
    kind: "administrator-recovery-code-use",
    accountId: administratorId,
    siteId: null,
    suspendedAt: null,
    endsAt: null,
    occurredAt,
  });
}

export function recordSiteLinkRevocation(
  manager: EntityManager,
  accountId: string,
  siteId: string,
  occurredAt: Date,
) {
  return recordSuspensionChange(manager, {
    kind: "site-link-revocation",
    accountId,
    siteId,
    suspendedAt: null,
    endsAt: null,
    occurredAt,
  });
}

export async function recordSuspensionChange(
  manager: EntityManager,
  change: SuspensionChange,
) {
  await manager.getRepository(suspensionLedger).insert({
    ...change,
    id: randomUUID(),
  });
}

export async function protectPendingSuspensionChanges(
  manager: EntityManager,
  directory: string,
  verifyMount: (directory: string) => Promise<void>,
  write: typeof appendRecoveryFile = appendRecoveryFile,
) {
  const ledger = manager.getRepository(suspensionLedger);
  const pending = await ledger.find({
    where: { protectedAt: IsNull() },
    order: { sequence: "ASC" },
    take: 20,
  });
  if (pending.length === 0) return;
  await verifyMount(directory);
  for (const {
    id,
    sequence,
    accountId,
    siteId,
    suspendedAt,
    endsAt,
    occurredAt,
    kind = "suspension",
    sessionVersion,
    passwordRenewalRequired,
  } of pending) {
    const target = { kind, sequence, accountId, siteId, at: occurredAt };
    await write(
      directory,
      `${kind}-${id}.json`,
      kind === "suspension"
        ? { ...target, suspendedAt, endsAt }
        : kind === "administrator-site-deletion"
          ? { ...target, dueAt: endsAt }
          : kind === "administrator-recovery-code-use"
            ? {
                kind,
                sequence,
                administratorId: accountId,
                codeId: id,
                at: occurredAt,
              }
            : kind === "site-link-revocation"
              ? target
              : { ...target, sessionVersion, passwordRenewalRequired },
    );
    await ledger.update(
      { id, protectedAt: IsNull() },
      { protectedAt: new Date() },
    );
  }
}
