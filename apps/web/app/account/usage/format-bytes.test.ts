import { expect, it } from "vitest";
import { formatBytes } from "./format-bytes";

it("scales bytes to readable units in the active language", () => {
  expect(formatBytes("0", "en")).toBe("0 B");
  expect(formatBytes("999", "en")).toBe("999 B");
  expect(formatBytes("312000000", "en")).toBe("312 MB");
  expect(formatBytes("1000000000", "tr")).toBe("1 GB");
  expect(formatBytes("1500000000", "tr")).toBe("1,5 GB");
  expect(formatBytes("9007199254740993", "en")).toBe("9 PB");
});
