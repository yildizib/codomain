import type { EntityManager } from "typeorm";

export type RecordAdminAudit = (
  manager: EntityManager,
  event: {
    occurredAt: Date;
    actor: string;
    action: string;
    outcome: "succeeded" | "denied" | "failed";
    details?: {
      accountId?: string;
      siteId?: string;
      adminId?: string;
      reason?: string;
      previous?: string;
      next?: string;
    };
  },
) => Promise<void>;
