import { expect, it } from "vitest";
import { inspectSource, inspectWorkspace } from "../scripts/check-boundaries";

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
  expect(
    inspectSource(
      "apps/web/app/page.tsx",
      'type M = import("@codomain/operations").M;',
    ),
  ).toHaveLength(1);
  expect(
    inspectSource(
      "contracts/src/index.ts",
      'export * from "@codomain/operations";',
    ),
  ).toHaveLength(1);
});

it("keeps the domain independent of the framework and adapters", () => {
  expect(
    inspectSource(
      "modules/sites/src/domain/site.ts",
      'import "@nestjs/common";',
    ),
  ).toHaveLength(1);
  expect(
    inspectSource(
      "modules/sites/src/domain/site.ts",
      'import "../infrastructure/storage";',
    ),
  ).toHaveLength(1);
});

it("permits public and app composition entry points but rejects cross-owner internals", () => {
  expect(
    inspectSource(
      "apps/worker/src/main.ts",
      `
    import "@codomain/operations";
    import "@codomain/operations/composition";
  `,
    ),
  ).toEqual([]);
  expect(
    inspectSource("apps/api/src/main.ts", 'import "@codomain/worker";'),
  ).toHaveLength(1);
  expect(
    inspectSource("modules/sites/src/index.ts", 'import "@codomain/api";'),
  ).toHaveLength(1);
  const application = "modules/sites/src/application/create-site.ts";
  expect(
    inspectSource(
      application,
      'import type { Limits } from "@codomain/usage";',
    ),
  ).toEqual([]);
  expect(
    inspectSource(application, 'import "@codomain/usage/composition";'),
  ).toHaveLength(1);
  expect(
    inspectSource(
      application,
      'import "../../../usage/src/application/limits.js";',
    ),
  ).toHaveLength(1);
  expect(
    inspectSource(application, 'import("../infrastructure/storage.js");'),
  ).toHaveLength(1);
  expect(
    inspectSource(
      "modules/sites/src/index.ts",
      'export * from "./infrastructure/storage.js";',
    ),
  ).toHaveLength(1);
});

it("rejects cycles through public module interfaces", () => {
  const sites = {
    path: "modules/sites/src/application/create.ts",
    content: 'import "@codomain/usage";',
  };
  const usage = {
    path: "modules/usage/src/application/quota.ts",
    content: 'export type { Status } from "@codomain/sites";',
  };
  expect(inspectWorkspace([sites])).toEqual([]);
  expect(inspectWorkspace([sites, usage])).toEqual([
    "Module dependency cycle: sites -> usage -> sites",
  ]);
});

it("rejects SQL strings while permitting structured TypeORM operations", () => {
  const migration =
    "modules/sites/src/infrastructure/migrations/create-site.ts";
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
      "modules/sites/src/infrastructure/sites.ts",
      'repository.where("name = :name", { name });',
    ),
  ).toHaveLength(1);
  expect(
    inspectSource(
      "modules/sites/src/infrastructure/sites.ts",
      "manager.transaction((tx) => tx.save(site));",
    ),
  ).toEqual([]);
});
