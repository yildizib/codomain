import { createHash } from "node:crypto";
import { MigrationExecutor, type DataSource } from "typeorm";

function fingerprint(names: readonly string[]) {
  return createHash("sha256")
    .update(JSON.stringify([...names].sort()))
    .digest("hex");
}

export async function readReleaseSchema(database: DataSource) {
  const executed = await new MigrationExecutor(
    database,
  ).getExecutedMigrations();
  const expected = database.migrations.map(
    (migration) => migration.name ?? migration.constructor.name,
  );
  expected.sort((left, right) =>
    left.slice(-13).localeCompare(right.slice(-13)),
  );
  const applied = executed.map(({ name }) => name);
  const appliedSet = new Set(applied);
  const base = {
    actual: fingerprint(applied),
    required: fingerprint(expected),
  };
  if (
    appliedSet.size !== applied.length ||
    expected.slice(0, applied.length).some((name) => !appliedSet.has(name)) ||
    applied.length > expected.length
  ) {
    return { ...base, status: "incompatible" as const };
  }
  if (applied.length === 0) {
    const runner = database.createQueryRunner();
    try {
      const tables = await runner.getTables();
      const hasApplicationTables = tables.some(
        ({ schema }) =>
          schema !== "pg_catalog" && schema !== "information_schema",
      );
      return {
        ...base,
        status: hasApplicationTables
          ? ("incompatible" as const)
          : ("empty" as const),
      };
    } finally {
      await runner.release();
    }
  }
  return {
    ...base,
    status:
      applied.length === expected.length
        ? ("current" as const)
        : ("pending" as const),
  };
}
