import { randomUUID } from "node:crypto";
import type { DataSource, EntityManager } from "typeorm";
import type { BootstrapStore } from "../application/admin-bootstrap.js";
import type {
  AdminSetupDraft,
  AdminSetupStore,
} from "../application/admin-setup.js";
import { hasSetupGrant } from "../domain/admin-setup.js";
import type { RecordAdminAudit } from "./admin-audit-port.js";
import {
  adminAccount,
  adminRecoveryCode,
  adminSetup,
  adminSetupId,
  type AdminSetupRow,
} from "./admin-schema.js";

function bootstrapState(row: AdminSetupRow) {
  return {
    tokenDigest: row.tokenDigest,
    grantDigest: row.grantDigest,
    expiresAt: row.expiresAt.getTime(),
    completed: row.completed,
  };
}

function canPrepare(row: AdminSetupRow, grantDigest: string, now: number) {
  return (
    hasSetupGrant(bootstrapState(row), grantDigest, now) &&
    (!row.draft || row.draft.otp.codeExpiresAt <= now)
  );
}

export class PostgresAdminBootstrap implements BootstrapStore, AdminSetupStore {
  constructor(
    private readonly database: DataSource,
    private readonly recordAudit: RecordAdminAudit,
    private readonly activateSmtp: (
      manager: EntityManager,
      envelope: string,
    ) => Promise<void>,
  ) {}

  update(
    change: Parameters<BootstrapStore["update"]>[0],
    action: Parameters<BootstrapStore["update"]>[1],
  ): Promise<boolean> {
    return this.database.transaction(async (manager) => {
      const setup = manager.getRepository(adminSetup);
      const current = await setup.findOneOrFail({
        where: { id: adminSetupId },
        lock: { mode: "pessimistic_write" },
      });
      const next = change(bootstrapState(current));
      if (next) {
        await setup.update(adminSetupId, {
          ...next,
          expiresAt: new Date(next.expiresAt),
          draft: null,
        });
      }
      if (next || action === "bootstrap.issued") {
        await this.recordAudit(manager, {
          occurredAt: new Date(),
          actor: action === "bootstrap.issued" ? "host-cli" : "setup-token",
          action,
          outcome: next ? "succeeded" : "denied",
        });
      }
      return next !== undefined;
    });
  }

  async canPrepare(grantDigest: string, now: number): Promise<boolean> {
    const current = await this.database
      .getRepository(adminSetup)
      .findOneByOrFail({ id: adminSetupId });
    return canPrepare(current, grantDigest, now);
  }

  stage(grantDigest: string, draft: AdminSetupDraft, clock: () => number) {
    return this.database.transaction(async (manager) => {
      const setup = manager.getRepository(adminSetup);
      const current = await setup.findOneOrFail({
        where: { id: adminSetupId },
        lock: { mode: "pessimistic_write" },
      });
      if (!canPrepare(current, grantDigest, clock())) return false;
      await setup.update(adminSetupId, { draft });
      return true;
    });
  }

  finish(
    grantDigest: string,
    clock: () => number,
    decide: Parameters<AdminSetupStore["finish"]>[2],
  ) {
    return this.database.transaction(async (manager) => {
      const setup = manager.getRepository(adminSetup);
      const current = await setup.findOneOrFail({
        where: { id: adminSetupId },
        lock: { mode: "pessimistic_write" },
      });
      const now = clock();
      const draft = current.draft;
      if (!draft || !hasSetupGrant(bootstrapState(current), grantDigest, now))
        return false;

      const result = decide(draft, now);
      if (result.status === "unavailable") return false;
      if (result.status !== "verified") {
        await setup.update(adminSetupId, {
          draft:
            result.status === "rejected" ? { ...draft, otp: result.otp } : null,
        });
        await this.recordAudit(manager, {
          occurredAt: new Date(now),
          actor: "setup-grant",
          action: "setup.verify-email",
          outcome: "denied",
        });
        return false;
      }

      const id = randomUUID();
      await manager.getRepository(adminAccount).insert({
        id,
        email: draft.email,
        language: draft.language,
        passwordHash: draft.passwordHash,
        verifiedAt: new Date(now),
      });
      await manager
        .getRepository(adminRecoveryCode)
        .insert(
          result.recoveryDigests.map((digest) => ({ digest, adminId: id })),
        );
      await setup.update(adminSetupId, {
        tokenDigest: null,
        grantDigest: null,
        completed: true,
        customerAccessOpen: true,
        draft: null,
      });
      await this.activateSmtp(manager, draft.smtpEnvelope);
      await this.recordAudit(manager, {
        occurredAt: new Date(now),
        actor: id,
        action: "setup.completed",
        outcome: "succeeded",
      });
      return true;
    });
  }
}
