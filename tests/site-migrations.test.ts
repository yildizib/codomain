import { expect, it, vi } from "vitest";
import { SiteDraft1765756806200 } from "../modules/content/src/infrastructure/1765756806200-site-draft";
import { Sites1765756806100 } from "../modules/sites/src/infrastructure/1765756806100-sites";
import { SiteCapacity1765756806000 } from "../modules/usage/src/infrastructure/1765756806000-site-capacity";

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
