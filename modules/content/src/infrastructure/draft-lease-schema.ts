import { EntitySchema } from "typeorm";
import type { DraftLeaseState } from "../domain/draft-lease.js";

export interface DraftLeaseRow extends DraftLeaseState {
  draftId: string;
  inactivitySeconds?: number | null;
}

export const draftLeases = new EntitySchema<DraftLeaseRow>({
  name: "DraftLease",
  tableName: "content_draft_lease",
  columns: {
    draftId: { name: "draft_id", type: "uuid", primary: true },
    id: { type: "uuid", unique: true },
    workSessionId: { name: "work_session_id", type: "uuid", unique: true },
    tokenId: { name: "token_id", type: "uuid" },
    activityExpiresAt: { name: "activity_expires_at", type: "timestamptz" },
    released: { type: "boolean" },
    inactivitySeconds: {
      name: "inactivity_seconds",
      type: "integer",
      nullable: true,
    },
    processingOperationId: {
      name: "processing_operation_id",
      type: "uuid",
      nullable: true,
    },
    processingExpiresAt: {
      name: "processing_expires_at",
      type: "timestamptz",
      nullable: true,
    },
  },
  indices: [{ name: "ix_content_draft_lease_token", columns: ["tokenId"] }],
});
