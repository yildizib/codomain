import { expect, it, vi } from "vitest";
import {
  AllocateSite,
  type SiteAllocationStore,
  type SiteOwner,
} from "../src/application/allocate-site.js";

const owner: SiteOwner = { accountId: "owner-one", channel: "panel" };

it("canonicalizes site names and addresses before attempting owner-scoped allocation", async () => {
  const store = {
    create: vi.fn<SiteAllocationStore["create"]>().mockResolvedValue({
      status: "created",
      siteId: "site-one",
      draftId: "draft-one",
    }),
    availableLabels: vi.fn(),
  };
  const sites = new AllocateSite(store);
  const input = { name: " Yıldız — Portfolyo ", label: "Atlas-9" };
  for (const label of [" At-Las ", "a--b", "x", "İstanbul", "a".repeat(33)]) {
    expect(await sites.create(owner, { ...input, label })).toEqual({
      status: "invalid-address",
    });
  }
  expect(await sites.create(owner, { ...input, name: " " })).toEqual({
    status: "invalid-name",
  });
  expect(
    await sites.create(owner, { ...input, description: "ü".repeat(501) }),
  ).toEqual({ status: "invalid-description" });
  expect(store.create).not.toHaveBeenCalled();
  expect(await sites.create(owner, input)).toEqual({
    status: "created",
    siteId: "site-one",
    draftId: "draft-one",
    label: "atlas-9",
  });
  expect(store.create).toHaveBeenCalledExactlyOnceWith({
    owner,
    name: "Yıldız — Portfolyo",
    nameKey: "yıldız — portfolyo",
    label: "atlas-9",
    description: null,
  });
});

it("offers five available alternatives without changing the submitted hostname", async () => {
  const store = {
    create: vi.fn<SiteAllocationStore["create"]>().mockResolvedValue({
      status: "address-unavailable",
    }),
    availableLabels: vi
      .fn<SiteAllocationStore["availableLabels"]>()
      .mockImplementationOnce(async (labels) => labels.slice(0, 3))
      .mockImplementationOnce(async (labels) => labels.slice(0, 3)),
  };
  const label = `${"a".repeat(29)}-ab`;
  const result = await new AllocateSite(store).create(owner, {
    name: "Atlas",
    label,
  });
  expect(result).toEqual({
    status: "address-unavailable",
    suggestions: expect.arrayContaining([`${"a".repeat(29)}-2`]),
  });
  if (!("suggestions" in result)) throw new Error("Expected alternatives.");
  expect(result.suggestions).toHaveLength(5);
  expect(new Set(result.suggestions).size).toBe(5);
  expect(result.suggestions.every((candidate) => candidate.length <= 32)).toBe(
    true,
  );
  expect(store.create).toHaveBeenCalledTimes(1);
});
