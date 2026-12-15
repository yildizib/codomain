import { expect, it } from "vitest";
import { auditBlocksMerge } from "../scripts/check-dependencies";

const clean = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 };
const report = (counts: Partial<typeof clean>) => ({
  metadata: { vulnerabilities: { ...clean, ...counts } },
});

it("allows low and moderate findings without failing the gate", () => {
  expect(auditBlocksMerge(report({ low: 1, moderate: 2 }))).toBe(false);
});

it.each([{ high: 1 }, { critical: 1 }])("blocks on %j", (counts) => {
  expect(auditBlocksMerge(report(counts))).toBe(true);
});

it("fails closed when the audit reports an error or invalid counts", () => {
  expect(() => auditBlocksMerge({ error: "Registry unavailable" })).toThrow();
  expect(() => auditBlocksMerge(report({ high: -1 }))).toThrow();
});
