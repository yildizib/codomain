import { afterEach, expect, it, vi } from "vitest";
import { createLocalDataSource } from "../packages/infrastructure/src/database";

const localEnvironment = {
  CODOMAIN_DB_HOST: "postgres",
  CODOMAIN_DB_PASSWORD: "local-unit-test-value",
};

afterEach(() => vi.restoreAllMocks());

it("creates a local DataSource without synchronization or logging", () => {
  const database = createLocalDataSource(localEnvironment);
  expect(database.options).toMatchObject({
    type: "postgres",
    host: "postgres",
    port: 5432,
    synchronize: false,
    logging: false,
  });
  expect(database.isInitialized).toBe(false);
});

it.each([
  { CODOMAIN_DB_HOST: "" },
  { CODOMAIN_DB_PASSWORD: "" },
  { CODOMAIN_DB_PORT: "0" },
  { CODOMAIN_DB_PORT: "65536" },
  { CODOMAIN_DB_PORT: "5432x" },
])("rejects invalid settings before connecting: %j", (overrides) => {
  expect(() =>
    createLocalDataSource({ ...localEnvironment, ...overrides }),
  ).toThrow("Invalid local database configuration.");
});
