import { expect, it, vi } from "vitest";
import { readSiteVersionHeads } from "../modules/publishing/src/infrastructure/site-version-heads";

type Manager = Parameters<typeof readSiteVersionHeads>[0];
const [a, b, c] = ["a", "b", "c"].map((letter) => letter.repeat(8));
const live = "live-version";

function database(
  states: object[],
  active: object[],
  liveVersions: object[] = [],
) {
  const versions = {
    find: vi.fn(async ({ where }: { where: { id?: unknown } }) =>
      where.id ? liveVersions : active,
    ),
  };
  const publishing = { find: vi.fn().mockResolvedValue(states) };
  const manager = {
    getRepository: ({ options }: { options: { name: string } }) =>
      options.name === "PublishingSite" ? publishing : versions,
  } as unknown as Manager;
  return { manager, versions, publishing };
}

it("reads every site in two bounded queries and returns nothing for no sites", async () => {
  const empty = database([], []);
  expect(await readSiteVersionHeads(empty.manager, [])).toEqual(new Map());
  expect(empty.publishing.find).not.toHaveBeenCalled();

  const { manager, versions, publishing } = database(
    [{ siteId: a, liveVersionId: live }],
    [],
    [{ id: live, siteId: a, number: 4 }],
  );
  await readSiteVersionHeads(manager, [
    { id: a!, generation: 0 },
    { id: b!, generation: 0 },
  ]);
  expect(publishing.find).toHaveBeenCalledOnce();
  expect(versions.find).toHaveBeenCalledTimes(2);
});

it("reports the live number and the newest preview of the current link generation", async () => {
  const { manager } = database(
    [
      { siteId: a, liveVersionId: live },
      { siteId: b, liveVersionId: null },
    ],
    [
      { siteId: a, number: 2, previewGeneration: 1 },
      { siteId: a, number: 6, previewGeneration: 1 },
      { siteId: a, number: 9, previewGeneration: 0 },
      { siteId: b, number: 3, previewGeneration: 0 },
    ],
    [{ id: live, siteId: a, number: 5 }],
  );
  const heads = await readSiteVersionHeads(manager, [
    { id: a!, generation: 1 },
    { id: b!, generation: 0 },
    { id: c!, generation: 0 },
  ]);
  expect(heads.get(a!)).toEqual({ live: 5, preview: 6 });
  expect(heads.get(b!)).toEqual({ live: null, preview: 3 });
  expect(heads.get(c!)).toEqual({ live: null, preview: null });
});

it("ignores a live id that belongs to another site", async () => {
  const { manager } = database(
    [{ siteId: a, liveVersionId: live }],
    [],
    [{ id: live, siteId: b, number: 5 }],
  );
  const heads = await readSiteVersionHeads(manager, [
    { id: a!, generation: 0 },
  ]);
  expect(heads.get(a!)).toEqual({ live: null, preview: null });
});
