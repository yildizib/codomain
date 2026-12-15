import { expect, it } from "vitest";
import { inspectSource } from "../scripts/check-boundaries";

it("rejects server imports from web entry points", () => {
  expect(
    inspectSource("apps/web/app/page.tsx", 'import "typeorm";'),
  ).toHaveLength(1);
  expect(
    inspectSource(
      "apps/web/app/page.tsx",
      'export * from "../../api/src/main";',
    ),
  ).toHaveLength(1);
  expect(
    inspectSource("apps/web/app/page.tsx", 'import("@codomain/contracts");'),
  ).toEqual([]);
});

it("keeps the domain independent of the framework and adapters", () => {
  expect(
    inspectSource("packages/domain/src/site.ts", 'import "@nestjs/common";'),
  ).toHaveLength(1);
  expect(
    inspectSource(
      "packages/domain/src/site.ts",
      'import "../../infrastructure/src/storage";',
    ),
  ).toHaveLength(1);
});

it("rejects SQL strings while permitting structured TypeORM operations", () => {
  const migration = "packages/infrastructure/src/migrations/create-site.ts";
  expect(
    inspectSource(
      migration,
      'await runner.query("CREATE TABLE site (id int)");',
    ),
  ).not.toEqual([]);
  expect(
    inspectSource(
      migration,
      'await runner.createTable(new Table({ name: "site", columns: [] }));',
    ),
  ).toEqual([]);
  expect(
    inspectSource(
      "packages/infrastructure/src/sites.ts",
      'repository.where("name = :name", { name });',
    ),
  ).toHaveLength(1);
  expect(
    inspectSource(
      "packages/infrastructure/src/sites.ts",
      "manager.transaction((tx) => tx.save(site));",
    ),
  ).toEqual([]);
});
