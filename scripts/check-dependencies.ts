import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const severities = ["info", "low", "moderate", "high", "critical"] as const;

export function auditBlocksMerge(report: unknown): boolean {
  if (
    typeof report !== "object" ||
    report === null ||
    "error" in report ||
    !("metadata" in report)
  ) {
    throw new Error("The dependency audit did not return a valid report.");
  }
  const metadata = report.metadata;
  if (
    typeof metadata !== "object" ||
    metadata === null ||
    !("vulnerabilities" in metadata)
  ) {
    throw new Error("The dependency audit did not return severity counts.");
  }
  const counts = metadata.vulnerabilities;
  if (typeof counts !== "object" || counts === null) {
    throw new Error("The dependency audit did not return severity counts.");
  }
  const entries = counts as Record<string, unknown>;
  for (const severity of severities) {
    const count = entries[severity];
    if (
      typeof count !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 0
    ) {
      throw new Error(`Invalid dependency audit count: ${severity}.`);
    }
  }
  return Number(entries.high) > 0 || Number(entries.critical) > 0;
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const audit = spawnSync("pnpm", ["audit", "--json"], { encoding: "utf8" });
  if (audit.error || (audit.status !== 0 && audit.status !== 1)) {
    console.error("Could not run the dependency audit.");
    process.exitCode = 1;
  } else {
    try {
      const report: unknown = JSON.parse(audit.stdout);
      const blocked = auditBlocksMerge(report);
      console.log(JSON.stringify(report, null, 2));
      if (blocked) process.exitCode = 1;
    } catch (error) {
      console.error(
        error instanceof Error ? error.message : "Invalid dependency audit.",
      );
      process.exitCode = 1;
    }
  }
}
