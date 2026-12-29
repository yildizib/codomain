import { expect, it, vi } from "vitest";
import { SiteDraft1765756806200 } from "../modules/content/src/infrastructure/migrations/1765756806200-site-draft";
import { Sites1765756806100 } from "../modules/sites/src/infrastructure/migrations/1765756806100-sites";
import { SiteCapacity1765756806000 } from "../modules/usage/src/infrastructure/migrations/1765756806000-site-capacity";
import { SiteLifecycle1765756806500 } from "../modules/sites/src/infrastructure/migrations/1765756806500-site-lifecycle";
import { SiteAddressLimit1765756806510 } from "../modules/usage/src/infrastructure/migrations/1765756806510-site-address-limit";
import { SiteDeletionLedger1765756806520 } from "../modules/operations/src/infrastructure/migrations/1765756806520-site-deletion-ledger";

it("creates the site tables with protected ownership and refuses to roll back customer data", async () => {
  const count = vi.fn().mockResolvedValue(1);
  const insert = vi.fn();
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const runner = {
    manager: { getRepository: () => ({ count, insert }) },
    createTable,
    dropTable,
  } as unknown as Parameters<Sites1765756806100["up"]>[0];
  const capacity = new SiteCapacity1765756806000();
  const sites = new Sites1765756806100();
  const draft = new SiteDraft1765756806200();
  await capacity.up(runner);
  await sites.up(runner);
  await draft.up(runner);
  expect(insert).toHaveBeenCalledWith({ id: 1, defaultLimit: 5 });
  expect(createTable.mock.calls.map(([table]) => table.name)).toEqual([
    "usage_site_limit",
    "usage_site_capacity",
    "sites_site",
    "sites_hostname_claim",
    "content_site_draft",
  ]);
  await expect(draft.down(runner)).rejects.toThrow(
    "Refusing to drop customer drafts",
  );
  await expect(sites.down(runner)).rejects.toThrow(
    "Refusing to drop customer sites",
  );
  expect(dropTable).not.toHaveBeenCalled();
  count.mockResolvedValue(0);
  await draft.down(runner);
  await sites.down(runner);
  await capacity.down(runner);
  expect(dropTable.mock.calls.flat()).toEqual([
    "content_site_draft",
    "sites_hostname_claim",
    "sites_site",
    "usage_site_capacity",
    "usage_site_limit",
  ]);
});

it("adds lifecycle state without dropping existing site data and guards rollback", async () => {
  const count = vi.fn().mockResolvedValue(1);
  const countBy = vi.fn().mockResolvedValue(0);
  const addColumns = vi.fn();
  const dropColumns = vi.fn();
  const createTable = vi.fn();
  const dropTable = vi.fn();
  const runner = {
    manager: { getRepository: () => ({ count, countBy }) },
    addColumns,
    dropColumns,
    createTable,
    dropTable,
  } as unknown as Parameters<SiteLifecycle1765756806500["up"]>[0];
  const migrations = [
    new SiteLifecycle1765756806500(),
    new SiteAddressLimit1765756806510(),
    new SiteDeletionLedger1765756806520(),
  ];
  for (const migration of migrations) {
    await migration.up(runner);
    await expect(migration.down(runner)).rejects.toThrow("Refusing");
  }
  expect(addColumns.mock.calls.map(([table]) => table)).toEqual([
    "sites_site",
    "sites_hostname_claim",
  ]);
  expect(createTable.mock.calls.map(([table]) => table.name)).toEqual([
    "sites_address_change",
    "usage_site_address_limit",
    "operations_site_deletion",
  ]);
  expect(dropTable).not.toHaveBeenCalled();
  count.mockResolvedValue(0);
  countBy.mockResolvedValueOnce(1);
  await expect(migrations[0]!.down(runner)).rejects.toThrow("Refusing");
  for (const migration of migrations) await migration.down(runner);
  expect(dropTable).toHaveBeenCalledTimes(3);
  expect(dropColumns).toHaveBeenCalledTimes(2);
});
