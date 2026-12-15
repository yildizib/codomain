import { expect, it } from "vitest";
import {
  planVersionRetention,
  versionRetention,
} from "../modules/publishing/src/domain/version-retention";

it("rolls at capacity without evicting a live version or silently choosing another reset victim", () => {
  const v1 = { id: "v1", number: 1 };
  const v2 = { id: "v2", number: 2 };
  expect(planVersionRetention([v1], 2, "v1")).toEqual({ status: "available" });
  expect(planVersionRetention([v2, v1], 2, "v1")).toEqual({
    status: "available",
    evict: "v2",
  });
  expect(planVersionRetention([v2, v1], 2, null, "v1")).toEqual({
    status: "target-would-be-evicted",
  });
  expect(planVersionRetention([v2, v1], 2, "v1", "v1")).toEqual({
    status: "available",
    evict: "v2",
  });
});

it("rejects an over-limit capture and applies the default fifty-version capacity", () => {
  const versions = Array.from({ length: 50 }, (_, index) => ({
    id: `v${index + 1}`,
    number: index + 1,
  }));
  expect(planVersionRetention(versions, 2, null)).toEqual({
    status: "version-limit",
  });
  expect(
    planVersionRetention(versions, versionRetention.defaultLimit, "v1"),
  ).toEqual({ status: "available", evict: "v2" });
  expect(() => planVersionRetention([], 1, null)).toThrow(RangeError);
});
