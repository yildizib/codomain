import { DataSource, Migration, MigrationExecutor, Table } from "typeorm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readReleaseSchema } from "../src/infrastructure/release-schema";

const account = "Account1765756800000";
const archive = "Archive1765756801000";

function databaseWith(applied: string[], tables: Table[] = []) {
  const database = new DataSource({ type: "postgres" });
  Object.assign(database, {
    migrations: [{ name: archive }, { name: account }],
  });
  vi.spyOn(
    MigrationExecutor.prototype,
    "getExecutedMigrations",
  ).mockResolvedValue(
    applied.map(
      (name, index) => new Migration(index + 1, Number(name.slice(-13)), name),
    ),
  );
  const runner = database.createQueryRunner();
  vi.spyOn(database, "createQueryRunner").mockReturnValue(runner);
  const getTables = vi.spyOn(runner, "getTables").mockResolvedValue(tables);
  const release = vi.spyOn(runner, "release").mockResolvedValue();
  return { database, getTables, release };
}

afterEach(() => vi.restoreAllMocks());

describe("readReleaseSchema", () => {
  it("recognizes an empty database and releases the read-only inspection runner", async () => {
    const { database, getTables, release } = databaseWith(
      [],
      [new Table({ name: "pg_type", schema: "pg_catalog" })],
    );
    const state = await readReleaseSchema(database);
    expect(state.status).toBe("empty");
    expect(state.actual).not.toBe(state.required);
    expect(getTables).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  });

  it("refuses to treat data without migration history as an empty installation", async () => {
    const { database } = databaseWith(
      [],
      [new Table({ name: "an_existing_table", schema: "public" })],
    );
    expect((await readReleaseSchema(database)).status).toBe("incompatible");
  });

  it("reports a known partial migration history as pending", async () => {
    const { database, getTables } = databaseWith([account]);
    const state = await readReleaseSchema(database);
    expect(state.status).toBe("pending");
    expect(state.actual).not.toBe(state.required);
    expect(getTables).not.toHaveBeenCalled();
  });

  it("rejects a missing older migration instead of applying it out of order", async () => {
    const { database } = databaseWith([archive]);
    expect((await readReleaseSchema(database)).status).toBe("incompatible");
  });

  it("matches the release regardless of migration listing order", async () => {
    const { database } = databaseWith([account, archive]);
    const state = await readReleaseSchema(database);
    expect(state.status).toBe("current");
    expect(state.actual).toBe(state.required);
  });

  it.each([
    [account, account],
    [account, "Future1765756810000"],
  ])(
    "rejects duplicate or unknown migration history (%s, %s)",
    async (first, second) => {
      const { database } = databaseWith([first, second]);
      expect((await readReleaseSchema(database)).status).toBe("incompatible");
    },
  );
});
