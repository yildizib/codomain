import type { EntityManager } from "typeorm";

export type RecordAdminAudit = (
  manager: EntityManager,
  event: {
    occurredAt: Date;
    actor: string;
    action: string;
    outcome: "succeeded" | "denied" | "failed";
  },
) => Promise<void>;
