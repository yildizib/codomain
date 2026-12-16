import { createHash, randomUUID } from "node:crypto";
import { EntitySchema, MoreThan, type EntityManager } from "typeorm";

interface ScopedRestoreActor {
  adminId: string;
  version: number;
  token: string;
}

export interface ScopedRestoreAuthorizationRow {
  id: string;
  adminId: string;
  adminVersion: number;
  sessionDigest: string;
  commandDigest: string;
  expiresAt: Date;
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
    },
  });

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function authorizeScopedRestore(
  manager: EntityManager,
  actor: ScopedRestoreActor,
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
    sessionDigest: digest(actor.token),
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
