import { EntitySchema } from "typeorm";

export interface SiteRow {
  id: string;
  accountId: string;
  name: string;
  nameKey: string;
  description: string | null;
  createdAt: Date;
  state: "offline" | "online" | "trash";
}

export interface HostnameClaimRow {
  label: string;
  siteId: string | null;
  reserved: boolean;
}

export const sites = new EntitySchema<SiteRow>({
  name: "Site",
  tableName: "sites_site",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    name: { type: "varchar", length: 100 },
    nameKey: { name: "name_key", type: "text" },
    description: { type: "varchar", length: 500, nullable: true },
    createdAt: { name: "created_at", type: "timestamptz" },
    state: { type: "varchar" },
  },
  uniques: [{ name: "uq_sites_owner_name", columns: ["accountId", "nameKey"] }],
});

export const hostnameClaims = new EntitySchema<HostnameClaimRow>({
  name: "HostnameClaim",
  tableName: "sites_hostname_claim",
  columns: {
    label: {
      type: "varchar",
      length: 32,
      primary: true,
      primaryKeyConstraintName: "pk_sites_hostname_label",
    },
    siteId: { name: "site_id", type: "uuid", nullable: true },
    reserved: { type: "boolean", default: false },
  },
  uniques: [{ name: "uq_sites_current_hostname", columns: ["siteId"] }],
});
