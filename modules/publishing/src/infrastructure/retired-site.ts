import { EntitySchema } from "typeorm";

// The last version number of a site that an account restore removed.
export interface RetiredSiteRow {
  siteId: string;
  accountId: string;
  lastVersionNumber: number;
}

export const retiredSites = new EntitySchema<RetiredSiteRow>({
  name: "RetiredSite",
  tableName: "publishing_retired_site",
  columns: {
    siteId: { name: "site_id", type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    lastVersionNumber: { name: "last_version_number", type: "integer" },
  },
});
