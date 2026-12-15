import { EntitySchema } from "typeorm";
import type { OperationStatus } from "../application/reliable-jobs.js";

export interface CriticalOperation {
  id: string;
  status: OperationStatus;
  startedAt: Date | null;
}

export interface CriticalDispatch {
  operationId: string;
  createdAt: Date;
  dispatchedAt: Date | null;
}

export const criticalOperation = new EntitySchema<CriticalOperation>({
  name: "CriticalOperation",
  tableName: "critical_operation",
  columns: {
    id: { type: "uuid", primary: true },
    status: { type: "varchar" },
    startedAt: { name: "started_at", type: "timestamptz", nullable: true },
  },
});

export const criticalDispatch = new EntitySchema<CriticalDispatch>({
  name: "CriticalDispatch",
  tableName: "critical_dispatch",
  columns: {
    operationId: { name: "operation_id", type: "uuid", primary: true },
    createdAt: { name: "created_at", type: "timestamptz" },
    dispatchedAt: {
      name: "dispatched_at",
      type: "timestamptz",
      nullable: true,
    },
  },
});
