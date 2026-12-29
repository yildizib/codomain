import { expect, it } from "vitest";
import { formatBytes } from "./format-bytes";

it("scales bytes to readable units in the active language", () => {
  expect(formatBytes("0", "en")).toBe("0 B");
  expect(formatBytes("1023", "en")).toBe("1,023 B");
  expect(formatBytes("327155712", "en")).toBe("312 MB");
  expect(formatBytes("1073741824", "tr")).toBe("1 GB");
  expect(formatBytes("1610612736", "tr")).toBe("1,5 GB");
  expect(formatBytes("9007199254740993", "en")).toBe("8 PB");
});
