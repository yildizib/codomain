import { createHash, randomUUID } from "node:crypto";
import { EntitySchema, MoreThan, type EntityManager } from "typeorm";

export const scopedRestoreRunMilliseconds = 60 * 60_000;

interface ScopedRestoreActor {
  adminId: string;
  version: number;
  sessionDigest: string;
}

export interface ScopedRestoreAuthorizationRow {
  id: string;
  adminId: string;
  adminVersion: number;
  sessionDigest: string;
  commandDigest: string;
  expiresAt: Date;
  claimedAt: Date | null;
}

export const scopedRestoreAuthorization =
  new EntitySchema<ScopedRestoreAuthorizationRow>({
    name: "ScopedRestoreAuthorization",
    tableName: "operations_scoped_restore_authorization",
    columns: {
      id: { type: "uuid", primary: true },
      adminId: { name: "admin_id", type: "uuid", unique: true },
      adminVersion: { name: "admin_version", type: "integer" },
      sessionDigest: { name: "session_digest", type: "varchar", length: 64 },
      commandDigest: { name: "command_digest", type: "varchar", length: 64 },
      expiresAt: { name: "expires_at", type: "timestamptz" },
      claimedAt: { name: "claimed_at", type: "timestamptz", nullable: true },
    },
  });

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function authorizeScopedRestore(
  manager: EntityManager,
  actor: Omit<ScopedRestoreActor, "sessionDigest"> & { token: string },
  command: string,
  now: Date,
  previewExpiresAt: number,
) {
  const id = randomUUID();
  const expiresAt = new Date(
    Math.min(now.getTime() + 5 * 60_000, previewExpiresAt),
  );
  const repository = manager.getRepository(scopedRestoreAuthorization);
  await repository.delete({ adminId: actor.adminId });
  await repository.insert({
    id,
    adminId: actor.adminId,
    adminVersion: actor.version,
    sessionDigest: digest(actor.token),
    commandDigest: digest(command),
    expiresAt,
  });
  return { id, expiresAt };
}

function matchScopedRestoreAuthorization(
  actor: ScopedRestoreActor,
  authorizationId: string,
  verifiedCommand: string,
  now: Date,
) {
  return {
    id: authorizationId,
    adminId: actor.adminId,
    adminVersion: actor.version,
    sessionDigest: actor.sessionDigest,
    commandDigest: digest(verifiedCommand),
    expiresAt: MoreThan(now),
  };
}

export function hasScopedRestoreAuthorization(
  manager: EntityManager,
  actor: ScopedRestoreActor,
  authorizationId: string,
  verifiedCommand: string,
  now: Date,
) {
  return manager
    .getRepository(scopedRestoreAuthorization)
    .existsBy(
      matchScopedRestoreAuthorization(
        actor,
        authorizationId,
        verifiedCommand,
        now,
      ),
    );
}

// A large scope can outlast the approval window. The first run locks the exact
// grant and receives one bounded deadline; retries never extend it.
export async function claimScopedRestoreAuthorization(
  manager: EntityManager,
  actor: ScopedRestoreActor,
  authorizationId: string,
  verifiedCommand: string,
  now: Date,
) {
  const grants = manager.getRepository(scopedRestoreAuthorization);
  const grant = await grants.findOne({
    where: matchScopedRestoreAuthorization(
      actor,
      authorizationId,
      verifiedCommand,
      now,
    ),
    lock: { mode: "pessimistic_write" },
  });
  if (!grant) return false;
  if (!grant.claimedAt)
    await grants.update(
      { id: authorizationId },
      {
        claimedAt: now,
        expiresAt: new Date(now.getTime() + scopedRestoreRunMilliseconds),
      },
    );
  return true;
}

// The caller must verify and lock the active administrator and consume the
// authorization in the same transaction that records the restore operation.
export async function consumeScopedRestoreAuthorization(
  manager: EntityManager,
  actor: ScopedRestoreActor,
  authorizationId: string,
  verifiedCommand: string,
  now: Date,
) {
  const result = await manager
    .getRepository(scopedRestoreAuthorization)
    .delete(
      matchScopedRestoreAuthorization(
        actor,
        authorizationId,
        verifiedCommand,
        now,
      ),
    );
  return result.affected === 1;
}
