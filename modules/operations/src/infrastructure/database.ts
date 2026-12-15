import "reflect-metadata";
import { DataSource } from "typeorm";
import { criticalDispatch, criticalOperation } from "./critical-job-schema.js";
import { CriticalJobs1765756800000 } from "./migrations/1765756800000-critical-jobs.js";

export function createLocalDataSource(env: NodeJS.ProcessEnv): DataSource {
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
    entities: [criticalOperation, criticalDispatch],
    migrations: [CriticalJobs1765756800000],
  });
}
