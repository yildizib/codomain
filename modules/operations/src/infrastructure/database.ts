import "reflect-metadata";
import { DataSource, type DataSourceOptions } from "typeorm";
import { criticalDispatch, criticalOperation } from "./critical-job-schema.js";
import { CriticalJobs1765756800000 } from "./migrations/1765756800000-critical-jobs.js";
import { adminAudit } from "./admin-audit.js";
import { AdminAudit1765756805100 } from "./migrations/1765756805100-admin-audit.js";
import { AdminAuditDetails1765756806870 } from "./migrations/1765756806870-admin-audit-details.js";
import { SiteActivity1765756806300 } from "./migrations/1765756806300-site-activity.js";
import { siteActivity } from "./site-activity.js";
import { siteMutationReceipt } from "./site-mutation-receipt.js";
import { SiteMutationReceipts1765756806400 } from "./migrations/1765756806400-site-mutation-receipts.js";
import { siteDeletionLedger } from "./site-deletion-ledger.js";
import { SiteDeletionLedger1765756806520 } from "./migrations/1765756806520-site-deletion-ledger.js";
import { mcpSecurityLedger } from "./mcp-security-ledger.js";
import { McpSecurityLedger1765756806540 } from "./migrations/1765756806540-mcp-security-ledger.js";
import { mcpOperations } from "./mcp-operation.js";
import { McpOperations1765756806550 } from "./migrations/1765756806550-mcp-operations.js";
import { UploadAlerts1765756806590 } from "./migrations/1765756806590-upload-alerts.js";
import { uploadAlerts } from "./upload-alert.js";
import { ownerDeletionLedger } from "./owner-deletion-ledger.js";
import { OwnerDeletionLedger1765756806790 } from "./migrations/1765756806790-owner-deletion-ledger.js";
import { OwnerDeletionPurge1765756806810 } from "./migrations/1765756806810-owner-deletion-purge.js";
import { ownerExports } from "./owner-export.js";
import { OwnerExport1765756806830 } from "./migrations/1765756806830-owner-export.js";
import { ownerExportPolicies } from "./owner-export-policy.js";
import { OwnerExportPolicy1765756806850 } from "./migrations/1765756806850-owner-export-policy.js";
import { suspensionLedger } from "./suspension-ledger.js";
import { SuspensionLedger1765756806930 } from "./migrations/1765756806930-suspension-ledger.js";
import { AdministratorDeletionRecovery1765756806960 } from "./migrations/1765756806960-administrator-deletion-recovery.js";
import { scopedRestoreAuthorization } from "./scoped-restore-authorization.js";
import { ScopedRestoreClaim1765756807050 } from "./migrations/1765756807050-scoped-restore-claim.js";
import { ScopedRestoreAuthorization1765756807000 } from "./migrations/1765756807000-scoped-restore-authorization.js";
import { maintenanceWindows } from "./maintenance.js";
import { Maintenance1765756807020 } from "./migrations/1765756807020-maintenance.js";
import { VersionDeletionLedger1765756807040 } from "./migrations/1765756807040-version-deletion-ledger.js";
import { versionDeletionLedger } from "./version-deletion-ledger.js";

type ModulePersistence = Pick<DataSourceOptions, "entities" | "migrations">;

export function createLocalDataSource(
  env: NodeJS.ProcessEnv,
  modules: readonly ModulePersistence[] = [],
): DataSource {
  const host = env.CODOMAIN_DB_HOST;
  const password = env.CODOMAIN_DB_PASSWORD;
  const port = Number(env.CODOMAIN_DB_PORT ?? "5432");
  if (
    !host ||
    !password ||
    !/^\d+$/.test(env.CODOMAIN_DB_PORT ?? "5432") ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error("Invalid local database configuration.");
  }
  return new DataSource({
    type: "postgres",
    host,
    port,
    username: "codomain",
    database: "codomain",
    password,
    synchronize: false,
    connectTimeoutMS: 5000,
    logging: false,
    entities: [
      criticalOperation,
      criticalDispatch,
      adminAudit,
      siteActivity,
      siteMutationReceipt,
      siteDeletionLedger,
      mcpSecurityLedger,
      mcpOperations,
      uploadAlerts,
      ownerDeletionLedger,
      ownerExports,
      ownerExportPolicies,
      suspensionLedger,
      scopedRestoreAuthorization,
      maintenanceWindows,
      versionDeletionLedger,
      ...modules.flatMap(({ entities }) => Object.values(entities ?? {})),
    ],
    migrations: [
      CriticalJobs1765756800000,
      AdminAudit1765756805100,
      AdminAuditDetails1765756806870,
      SiteActivity1765756806300,
      SiteMutationReceipts1765756806400,
      SiteDeletionLedger1765756806520,
      McpSecurityLedger1765756806540,
      McpOperations1765756806550,
      UploadAlerts1765756806590,
      OwnerDeletionLedger1765756806790,
      OwnerDeletionPurge1765756806810,
      OwnerExport1765756806830,
      OwnerExportPolicy1765756806850,
      SuspensionLedger1765756806930,
      AdministratorDeletionRecovery1765756806960,
      ScopedRestoreAuthorization1765756807000,
      Maintenance1765756807020,
      VersionDeletionLedger1765756807040,
      ScopedRestoreClaim1765756807050,
      ...modules.flatMap(({ migrations }) => Object.values(migrations ?? {})),
    ],
  });
}
