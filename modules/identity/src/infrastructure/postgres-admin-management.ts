import { randomUUID } from "node:crypto";
import { IsNull, Not, type DataSource } from "typeorm";
import type { AdminSession } from "../application/admin-access.js";
import type { PasswordIdentitySecurity } from "../application/password-identity.js";
import {
  meetsPasswordPolicy,
  normalizeAccountEmail,
  type AccountLanguage,
} from "../domain/password-account.js";
import type { RecordAdminAudit } from "./admin-audit-port.js";
import {
  adminAccount,
  adminRecoveryCode,
  adminSetup,
  adminSetupId,
} from "./admin-schema.js";
import { lockActiveAdmin } from "./postgres-admin-access.js";

type AdminAction = "disable" | "enable" | "delete";

export class PostgresAdminManagement {
  constructor(
    private readonly database: DataSource,
    private readonly recordAudit: RecordAdminAudit,
    private readonly security: Pick<PasswordIdentitySecurity, "hashPassword">,
  ) {}

  async list(actor: AdminSession) {
    return this.database.transaction(async (manager) => {
      if (!(await lockActiveAdmin(manager, actor))) return undefined;
      return manager.getRepository(adminAccount).find({
        select: {
          id: true,
          email: true,
          language: true,
          verifiedAt: true,
          disabledAt: true,
        },
        order: { email: "ASC" },
      });
    });
  }

  async create(
    actor: AdminSession,
    input: { email: string; language: AccountLanguage; password: string },
  ) {
    const email = normalizeAccountEmail(input.email);
    if (!email || !meetsPasswordPolicy(input.password)) return "invalid";
    const passwordHash = await this.security.hashPassword(input.password);
    return this.database.transaction(async (manager) => {
      if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
      const id = randomUUID();
      const inserted = await manager
        .getRepository(adminAccount)
        .createQueryBuilder()
        .insert()
        .values({
          id,
          email,
          language: input.language,
          passwordHash,
          verifiedAt: null,
        })
        .orIgnore()
        .returning(["id"])
        .execute();
      const created = Array.isArray(inserted.raw) && inserted.raw.length === 1;
      await this.recordAudit(manager, {
        actor: actor.adminId,
        occurredAt: new Date(),
        action: "administrator.created",
        outcome: created ? "succeeded" : "denied",
        ...(created && {
          details: { adminId: id, next: "pending-verification" },
        }),
      });
      return created ? "created" : "duplicate";
    });
  }

  async change(actor: AdminSession, targetId: string, action: AdminAction) {
    return this.database.transaction(async (manager) => {
      // The bootstrap row is stable across the lifetime of a configured instance.
      await manager.getRepository(adminSetup).findOneOrFail({
        where: { id: adminSetupId },
        select: { id: true },
        lock: { mode: "pessimistic_write" },
      });
      if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
      const repository = manager.getRepository(adminAccount);
      const target = await repository.findOne({
        where: { id: targetId },
        lock: { mode: "pessimistic_write" },
      });
      if (!target) return "missing";
      const occurredAt = new Date();
      const audit = {
        actor: actor.adminId,
        occurredAt,
        action: `administrator.${action}`,
        details: {
          adminId: targetId,
          previous: target.disabledAt
            ? "disabled"
            : target.verifiedAt
              ? "active"
              : "pending-verification",
          next:
            action === "delete"
              ? "deleted"
              : action === "disable"
                ? "disabled"
                : target.verifiedAt
                  ? "active"
                  : "pending-verification",
        },
      };
      if (
        action !== "enable" &&
        target.verifiedAt &&
        !target.disabledAt &&
        (await repository.countBy({
          verifiedAt: Not(IsNull()),
          disabledAt: IsNull(),
        })) === 1
      ) {
        await this.recordAudit(manager, { ...audit, outcome: "denied" });
        return "last-active";
      }
      if (action === "delete") {
        await manager
          .getRepository(adminRecoveryCode)
          .delete({ adminId: targetId });
        await repository.delete(targetId);
      } else {
        const disabledAt = action === "disable" ? occurredAt : null;
        if (Boolean(target.disabledAt) === Boolean(disabledAt))
          return "unchanged";
        await repository.update(targetId, {
          disabledAt,
          sessionVersion: target.sessionVersion + 1,
        });
      }
      await this.recordAudit(manager, { ...audit, outcome: "succeeded" });
      return "changed";
    });
  }
}
