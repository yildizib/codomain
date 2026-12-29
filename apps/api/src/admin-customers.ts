import type {
  AdminCustomer,
  AdminCustomersQuery,
} from "@codomain/contracts/admin";
import { resolveUploadPolicy } from "@codomain/content/composition";
import {
  listAdminCustomers,
  lockActiveAdmin,
  readAdminCustomer,
} from "@codomain/identity/composition";
import type { createLocalDataSource } from "@codomain/operations/composition";
import {
  readLiveVersionNumbers,
  resolveVersionLimit,
} from "@codomain/publishing/composition";
import { countAdminSites, listAdminSites } from "@codomain/sites/composition";
import {
  readAdminTraffic,
  resolveSiteAddressChangeLimit,
  resolveSiteSlotLimit,
  resolveStorageLimits,
} from "@codomain/usage/composition";
import { decodeAdminCursor, encodeAdminCursor } from "./admin-cursor.js";

type Database = ReturnType<typeof createLocalDataSource>;
type Actor = Parameters<typeof lockActiveAdmin>[1];
const defaultPageSize = 25;

export function listAdminCustomerPage(
  database: Database,
  actor: Actor,
  query: AdminCustomersQuery,
) {
  return database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
    const cursor = decodeAdminCursor(query.cursor);
    if (cursor === "invalid") return "invalid";
    const page = await listAdminCustomers(
      manager,
      {
        ...(query.search && { search: query.search }),
        ...(query.state && { state: query.state }),
        ...(cursor && { cursor: { createdAt: cursor.at, id: cursor.id } }),
        limit: query.limit ?? defaultPageSize,
      },
      new Date(),
    );
    const counts = await countAdminSites(
      manager,
      page.customers.map(({ id }) => id),
    );
    return {
      customers: page.customers.map((customer) => ({
        id: customer.id,
        email: customer.email,
        createdAt: customer.createdAt.toISOString(),
        state: customer.state,
        siteCount: counts.get(customer.id) ?? 0,
      })),
      nextCursor: page.next
        ? encodeAdminCursor({ at: page.next.createdAt, id: page.next.id })
        : null,
    };
  });
}

export function readAdminCustomerDetail(
  database: Database,
  actor: Actor,
  accountId: string,
  hostnameSuffix: string,
) {
  return database.transaction(
    async (manager): Promise<AdminCustomer | "unauthorized" | "not-found"> => {
      if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
      const now = new Date();
      const customer = await readAdminCustomer(manager, accountId, now);
      if (!customer) return "not-found";
      const owned = await listAdminSites(manager, accountId, now);
      const siteIds = owned.map(({ id }) => id);
      const live = await readLiveVersionNumbers(manager, siteIds);
      const traffic = await readAdminTraffic(manager, accountId, siteIds, now);
      const slots = await resolveSiteSlotLimit(manager, accountId);
      const storage = await resolveStorageLimits(manager, accountId, null);
      const versions = await resolveVersionLimit(manager, accountId);
      const addresses = await resolveSiteAddressChangeLimit(manager, accountId);
      const uploads = await resolveUploadPolicy(manager, accountId);
      const sites: AdminCustomer["sites"] = [];
      for (const site of owned) {
        const usage = traffic.sites.get(site.id);
        sites.push({
          id: site.id,
          name: site.name,
          hostname: `${site.label}.${hostnameSuffix}`,
          state: site.state,
          suspended: site.suspended,
          liveVersion: live.get(site.id) ?? null,
          trafficMonth: traffic.month,
          trafficUsedBytes: String(usage?.usedBytes ?? 0n),
          trafficLimitBytes:
            usage?.limitBytes == null ? null : String(usage.limitBytes),
          trafficTopUpBytes: String(usage?.topUpBytes ?? 0n),
          trafficLimitSource: usage?.source ?? traffic.account.source,
          storageCapBytes: (
            await resolveStorageLimits(manager, accountId, site.id)
          ).siteBytes,
        });
      }
      return {
        customer: {
          id: customer.id,
          email: customer.email,
          createdAt: customer.createdAt.toISOString(),
          state: customer.state,
          siteCount: owned.filter(({ state }) => state !== "trash").length,
        },
        sites,
        limits: [
          { resource: "site-slots", ...slots },
          {
            resource: "account-storage-bytes",
            value: storage.accountBytes,
            source: storage.accountSource,
          },
          {
            resource: "monthly-site-traffic-bytes",
            value: Number(traffic.account.limitBytes),
            source: traffic.account.source,
          },
          {
            resource: "versions-per-site",
            value: versions.value ?? null,
            source: versions.source,
          },
          { resource: "subdomain-changes", ...addresses },
          { resource: "upload-file-bytes", ...uploads.fileBytes },
          { resource: "upload-batch-bytes", ...uploads.batchBytes },
          { resource: "upload-files-per-batch", ...uploads.batchFiles },
        ],
      };
    },
  );
}
