import { expect, it, vi } from "vitest";
import { readSiteLinkGenerations } from "../modules/sites/src/infrastructure/site-schema";

type Manager = Parameters<typeof readSiteLinkGenerations>[0];

it("reads the current link generation of an account's online and offline sites only", async () => {
  const find = vi.fn().mockResolvedValue([
    { id: "a", linkGeneration: 2 },
    { id: "b", linkGeneration: 0 },
  ]);
  const manager = {
    getRepository: () => ({ find }),
  } as unknown as Manager;
  expect(await readSiteLinkGenerations(manager, "account")).toEqual(
    new Map([
      ["a", 2],
      ["b", 0],
    ]),
  );
  const { where } = find.mock.calls[0]?.[0] as {
    where: { accountId: string; state: { value: string[] } };
  };
  expect(where.accountId).toBe("account");
  expect(where.state.value).toEqual(["online", "offline"]);
});
