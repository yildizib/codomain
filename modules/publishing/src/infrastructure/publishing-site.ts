import { EntitySchema } from "typeorm";

export interface PublishingSiteRow {
  siteId: string;
  lastVersionNumber: number;
  versionLimit: number;
  appliedVersionLimit: number;
  liveVersionId: string | null;
}

export const publishingSites = new EntitySchema<PublishingSiteRow>({
  name: "PublishingSite",
  tableName: "publishing_site",
  columns: {
    siteId: { name: "site_id", type: "uuid", primary: true },
    lastVersionNumber: { name: "last_version_number", type: "integer" },
    versionLimit: { name: "version_limit", type: "integer" },
    appliedVersionLimit: { name: "applied_version_limit", type: "integer" },
    liveVersionId: { name: "live_version_id", type: "uuid", nullable: true },
  },
});
