import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  EntitySchema,
  IsNull,
  MoreThan,
  Not,
  type EntityManager,
} from "typeorm";
import { passwordAccount } from "./account-schema.js";
import { isOwnerSuspended, lockVerifiedSiteOwner } from "./site-owner.js";

export interface McpCredentialRow {
  id: string;
  accountId: string;
  name: string;
  digest: string;
  state: "active" | "inactive" | "revoked";
  createdAt: Date;
  expiresAt: Date | null;
}

export const mcpCredentials = new EntitySchema<McpCredentialRow>({
  name: "McpCredential",
  tableName: "identity_mcp_credential",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    name: { type: "varchar", length: 100 },
    digest: { type: "varchar", length: 64, unique: true },
    state: { type: "varchar" },
    createdAt: { name: "created_at", type: "timestamptz" },
    expiresAt: { name: "expires_at", type: "timestamptz", nullable: true },
  },
  indices: [
    { name: "ix_identity_mcp_owner_state", columns: ["accountId", "state"] },
  ],
});

export interface McpCredentialLimitRow {
  scope: string;
  limit: number;
}

export const mcpCredentialLimits = new EntitySchema<McpCredentialLimitRow>({
  name: "McpCredentialLimit",
  tableName: "identity_mcp_credential_limit",
  columns: {
    scope: { type: "varchar", length: 36, primary: true },
    limit: { type: "integer" },
  },
});

export type McpCredentialDuration = 7 | 30 | 90 | 365 | null;
export async function saveMcpCredentialLimit(
  manager: EntityManager,
  accountId: string | null,
  value: number | null,
) {
  const scope = accountId ?? "default";
  const repository = manager.getRepository(mcpCredentialLimits);
  if (value === null) await repository.delete({ scope });
  else await repository.upsert({ scope, limit: value }, ["scope"]);
}
export type McpCredentialMutation =
  | { action: "rename"; id: string; name: string }
  | { action: "deactivate" | "reactivate" | "revoke"; id: string };

type SecurityRecorder = (
  manager: EntityManager,
  change: {
    accountId: string;
    tokenId: string;
    state: McpCredentialRow["state"];
    occurredAt: Date;
  },
) => Promise<void>;

function digest(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

function metadata(row: McpCredentialRow, now: Date) {
  return {
    id: row.id,
    name: row.name,
    state:
      row.state !== "revoked" && row.expiresAt && row.expiresAt <= now
        ? ("expired" as const)
        : row.state,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
}

export class PostgresMcpCredentials {
  constructor(private readonly database: EntityManager) {}

  async list(accountId: string) {
    const rows = await this.database.getRepository(mcpCredentials).find({
      where: { accountId },
      order: { createdAt: "DESC", id: "ASC" },
    });
    const now = new Date();
    return rows.map((row) => metadata(row, now));
  }

  async authenticate(secret: string) {
    if (!/^cdm_[A-Za-z0-9_-]{43}$/.test(secret)) return;
    const row = await this.database.getRepository(mcpCredentials).findOneBy({
      digest: digest(secret),
      state: "active",
    });
    if (!row || (row.expiresAt && row.expiresAt <= new Date())) return;
    const verified = await this.database
      .getRepository(passwordAccount)
      .findOne({
        where: { id: row.accountId },
        select: {
          id: true,
          verifiedAt: true,
          deletionDueAt: true,
          suspendedAt: true,
          suspensionEndsAt: true,
          suspensionCleanupPending: true,
        },
      });
    if (
      verified?.verifiedAt &&
      verified.deletionDueAt === null &&
      !isOwnerSuspended(verified)
    )
      return { accountId: row.accountId, tokenId: row.id };
  }

  issue(accountId: string, name: string, duration: McpCredentialDuration) {
    return this.database.transaction(async (manager) => {
      if (!(await this.lockOwner(manager, accountId)))
        return { status: "not-found" } as const;
      const now = new Date();
      const limit = await this.unavailableSlot(manager, accountId, now);
      if (limit !== undefined) return { status: "limit", limit } as const;
      const secret = `cdm_${randomBytes(32).toString("base64url")}`;
      const row: McpCredentialRow = {
        id: randomUUID(),
        accountId,
        name,
        digest: digest(secret),
        state: "active",
        createdAt: now,
        expiresAt:
          duration === null
            ? null
            : new Date(now.getTime() + duration * 86_400_000),
      };
      await manager.getRepository(mcpCredentials).insert(row);
      return {
        status: "issued",
        credential: metadata(row, now),
        secret,
      } as const;
    });
  }

  change(
    accountId: string,
    input: McpCredentialMutation,
    recordSecurity: SecurityRecorder,
  ) {
    return this.database.transaction(async (manager) => {
      if (!(await this.lockOwner(manager, accountId)))
        return { status: "not-found" } as const;
      const credentials = manager.getRepository(mcpCredentials);
      const row = await credentials.findOneBy({ accountId, id: input.id });
      if (!row) return { status: "not-found" } as const;
      if (row.state === "revoked" && input.action !== "revoke")
        return { status: "not-found" } as const;
      const now = new Date();
      const previousState = row.state;
      if (input.action === "rename") {
        row.name = input.name;
      } else if (input.action === "reactivate") {
        if (row.expiresAt && row.expiresAt <= now)
          return { status: "expired" } as const;
        if (row.state === "inactive") {
          const limit = await this.unavailableSlot(manager, accountId, now);
          if (limit !== undefined) return { status: "limit", limit } as const;
        }
        row.state = "active";
      } else {
        row.state = input.action === "revoke" ? "revoked" : "inactive";
      }
      await credentials.update(
        { id: row.id, accountId },
        { name: row.name, state: row.state },
      );
      if (previousState !== row.state) {
        await recordSecurity(manager, {
          accountId,
          tokenId: row.id,
          state: row.state,
          occurredAt: now,
        });
      }
      return { status: "changed", credential: metadata(row, now) } as const;
    });
  }

  private async lockOwner(manager: EntityManager, accountId: string) {
    return lockVerifiedSiteOwner(manager, accountId, "pessimistic_write");
  }

  private async unavailableSlot(
    manager: EntityManager,
    accountId: string,
    now: Date,
  ) {
    const settings = manager.getRepository(mcpCredentialLimits);
    const override = await settings.findOneBy({ scope: accountId });
    const limit =
      override?.limit ??
      (await settings.findOneBy({ scope: "default" }))?.limit ??
      5;
    const active = await manager.getRepository(mcpCredentials).countBy([
      { accountId, state: "active", expiresAt: IsNull() },
      { accountId, state: "active", expiresAt: MoreThan(now) },
    ]);
    return active >= limit ? limit : undefined;
  }
}

export async function lockActiveMcpCredential(
  manager: EntityManager,
  actor: { accountId: string; tokenId: string },
) {
  const { accountId, tokenId } = actor;
  if (!(await lockVerifiedSiteOwner(manager, accountId))) return false;
  const token = await manager.getRepository(mcpCredentials).findOne({
    where: { id: tokenId, accountId, state: "active" },
    lock: { mode: "pessimistic_read" },
  });
  return Boolean(token && (!token.expiresAt || token.expiresAt > new Date()));
}

export async function deactivateOwnedMcpCredentials(
  manager: EntityManager,
  accountId: string,
  occurredAt: Date,
  recordSecurity: SecurityRecorder,
) {
  const credentials = manager.getRepository(mcpCredentials);
  const active = await credentials.find({
    where: { accountId, state: "active" },
    select: { id: true },
    order: { id: "ASC" },
    lock: { mode: "pessimistic_write" },
  });
  if (active.length > 0) {
    await credentials.update(
      { accountId, state: "active" },
      { state: "inactive" },
    );
  }
  for (const { id } of active) {
    await recordSecurity(manager, {
      accountId,
      tokenId: id,
      state: "inactive",
      occurredAt,
    });
  }
}

export async function revokeOwnedMcpCredentials(
  manager: EntityManager,
  accountId: string,
  occurredAt: Date,
  recordSecurity: SecurityRecorder,
) {
  const credentials = manager.getRepository(mcpCredentials);
  const where = { accountId, state: Not<McpCredentialRow["state"]>("revoked") };
  const affected = await credentials.find({
    where,
    select: { id: true },
    order: { id: "ASC" },
    lock: { mode: "pessimistic_write" },
  });
  if (affected.length === 0) return [];
  await credentials.update(where, { state: "revoked" });
  for (const { id: tokenId } of affected) {
    await recordSecurity(manager, {
      accountId,
      tokenId,
      state: "revoked",
      occurredAt,
    });
  }
  return affected.map(({ id }) => id);
}
