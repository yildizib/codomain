import { randomUUID } from "node:crypto";
import { invalidateTokenDraftLeases } from "@codomain/content/composition";
import { recordAdministrativeNotification } from "@codomain/communications/composition";
import type { AdminAction } from "@codomain/contracts/admin";
import {
  endCustomerSessions,
  lockEmergencyCustomers,
  lockVerifiedOwnerForSuspension,
  revokeOwnedMcpCredentials,
} from "@codomain/identity/composition";
import {
  authorizeScopedRestore,
  recordAdminAudit,
  recordCriticalIntent,
  recordMcpSecurityChange,
  recordSuspensionChange,
} from "@codomain/operations/composition";
import {
  lockSiteForSuspension,
  saveAdministratorSiteDeletion,
} from "@codomain/sites/composition";
import { applyOwnerDeletion } from "./owner-deletion.js";

export function serializeAdminAction(command: AdminAction) {
  if (command.kind === "scoped-restore") {
    const { target } = command;
    return JSON.stringify([
      command.kind,
      target.scope,
      target.accountId,
      "siteId" in target ? target.siteId : null,
      "versionId" in target ? target.versionId : null,
      command.backupManifestSha256,
      command.previewSha256,
      command.reason,
    ]);
  }
  if ("target" in command) {
    return JSON.stringify([
      command.kind,
      command.target.scope,
      command.target.scope === "account" ? command.target.accountId : null,
      command.kind === "end-sessions" ? command.requirePasswordRenewal : null,
      command.reason,
    ]);
  }
  return JSON.stringify([
    command.kind,
    command.action,
    command.accountId,
    command.kind === "site-deletion" ? command.siteId : null,
    command.reason,
  ]);
}

export async function applyAdminAction(
  manager: Parameters<typeof applyOwnerDeletion>[0],
  actor: Parameters<typeof authorizeScopedRestore>[1],
  command: AdminAction,
  restorePreviewExpiresAt?: string,
) {
  const { adminId } = actor;
  if (command.kind === "scoped-restore") {
    const occurredAt = new Date();
    const previewExpiresAt = Date.parse(restorePreviewExpiresAt ?? "");
    if (
      !Number.isFinite(previewExpiresAt) ||
      previewExpiresAt <= occurredAt.getTime()
    ) {
      return "conflict";
    }
    const restoreAuthorization = await authorizeScopedRestore(
      manager,
      actor,
      serializeAdminAction(command),
      occurredAt,
      previewExpiresAt,
    );
    await recordAdminAudit(manager, {
      actor: adminId,
      action: "restore.authorized",
      outcome: "succeeded",
      occurredAt,
      details: {
        ...command.target,
        authorizationId: restoreAuthorization.id,
        reason: command.reason,
        backupManifestSha256: command.backupManifestSha256,
        previewSha256: command.previewSha256,
      },
    });
    return restoreAuthorization;
  }
  if ("target" in command)
    return applyEmergencyAction(manager, adminId, command);
  const { action, accountId, reason } = command;
  const owner = await lockVerifiedOwnerForSuspension(manager, accountId);
  if (!owner) return "not-found";
  const result =
    command.kind === "site-deletion"
      ? await applySiteDeletion(manager, command)
      : await applyOwnerDeletion(manager, owner, action, "administrator");
  if (result.status === "not-found") return "not-found";
  if (result.status !== "scheduled" && result.status !== "cancelled")
    return "conflict";
  await recordAdminAudit(manager, {
    actor: adminId,
    action:
      command.kind === "site-deletion"
        ? `site.deletion.${action}`
        : `account.deletion.${action}`,
    outcome: "succeeded",
    occurredAt: result.at,
    details: {
      accountId,
      reason,
      ...(command.kind === "site-deletion" && { siteId: command.siteId }),
      ...(result.status === "scheduled" && {
        dueAt: result.dueAt.toISOString(),
      }),
    },
  });
  await notifyOwner(
    manager,
    accountId,
    `${command.kind}-${result.status}`,
    result.at,
  );
  return "changed";
}

async function applyEmergencyAction(
  manager: Parameters<typeof applyOwnerDeletion>[0],
  adminId: string,
  command: Extract<AdminAction, { kind: "end-sessions" | "revoke-mcp" }>,
) {
  const { target, reason, kind } = command;
  const accountId = target.scope === "account" ? target.accountId : undefined;
  const owners = await lockEmergencyCustomers(manager, accountId);
  if (accountId && owners.length === 0) return "not-found";
  const at = new Date();
  let affectedAccounts = 0;
  for (const owner of owners) {
    if (kind === "end-sessions") {
      const state = await endCustomerSessions(
        manager,
        owner,
        command.requirePasswordRenewal,
      );
      await recordSuspensionChange(manager, {
        kind: "customer-session-revocation",
        accountId: owner.id,
        siteId: null,
        suspendedAt: null,
        endsAt: null,
        occurredAt: at,
        ...state,
      });
      await notifyOwner(
        manager,
        owner.id,
        state.passwordRenewalRequired
          ? "password-renewal-required"
          : "sessions-ended",
        at,
      );
    } else {
      const revoked = await revokeOwnedMcpCredentials(
        manager,
        owner.id,
        at,
        recordMcpSecurityChange,
      );
      if (revoked.length === 0) continue;
      for (const tokenId of revoked)
        await invalidateTokenDraftLeases(manager, tokenId);
      await notifyOwner(manager, owner.id, "mcp-tokens-revoked", at);
    }
    affectedAccounts++;
  }
  await recordAdminAudit(manager, {
    actor: adminId,
    action: `emergency.${kind}`,
    outcome: "succeeded",
    occurredAt: at,
    details: {
      ...target,
      reason,
      affectedAccounts,
      ...(kind === "end-sessions" && {
        requirePasswordRenewal: command.requirePasswordRenewal,
      }),
    },
  });
  return "changed";
}

async function notifyOwner(
  manager: Parameters<typeof applyOwnerDeletion>[0],
  accountId: string,
  administrativeKind: Parameters<
    typeof recordAdministrativeNotification
  >[1]["administrativeKind"],
  occurredAt: Date,
) {
  const administrativeId = randomUUID();
  await recordAdministrativeNotification(manager, {
    accountId,
    administrativeId,
    administrativeKind,
    occurredAt,
  });
  await recordCriticalIntent(manager, administrativeId, occurredAt);
}

async function applySiteDeletion(
  manager: Parameters<typeof applyOwnerDeletion>[0],
  command: Extract<AdminAction, { kind: "site-deletion" }>,
) {
  const { accountId, siteId, action } = command;
  const site = await lockSiteForSuspension(manager, accountId, siteId);
  if (!site) return { status: "not-found" } as const;
  const at = new Date();
  const current = site.administratorDeletionDueAt;
  if (action === "schedule" ? current : !current || current <= at)
    return { status: "conflict" } as const;
  const dueAt =
    action === "schedule" ? new Date(at.getTime() + 7 * 86_400_000) : null;
  await saveAdministratorSiteDeletion(manager, siteId, dueAt);
  await recordSuspensionChange(manager, {
    kind: "administrator-site-deletion",
    accountId,
    siteId,
    suspendedAt: null,
    endsAt: dueAt,
    occurredAt: at,
  });
  return dueAt
    ? ({ status: "scheduled", at, dueAt } as const)
    : ({ status: "cancelled", at } as const);
}
