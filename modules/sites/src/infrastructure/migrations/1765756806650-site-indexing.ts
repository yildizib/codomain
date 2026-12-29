import {
  TableColumn,
  type MigrationInterface,
  type QueryRunner,
} from "typeorm";
import { sites } from "../site-schema.js";

export class SiteIndexing1765756806650 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      "sites_site",
      new TableColumn({
        name: "live_indexing",
        type: "boolean",
        default: true,
      }),
    );
  }
  async down(runner: QueryRunner) {
    if (
      await runner.manager
        .getRepository(sites)
        .existsBy({ liveIndexing: false })
    )
      throw new Error("Refusing to discard disabled live indexing settings.");
    await runner.dropColumn("sites_site", "live_indexing");
  }
}
