import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (environment: string) =>
  readFileSync(
    new URL(`../deployment/${environment}/Caddyfile`, import.meta.url),
    "utf8",
  );

function section(file: string, start: string) {
  const from = file.indexOf(start);
  if (from < 0) throw new Error(`The gateway has no section "${start}".`);
  return file.slice(from, file.indexOf("\n}\n", from) + 3);
}

// Compose mounts and backups archive one file, so the two gateways cannot share
// an import. Customer delivery is proved on the local one.
it.each(["(customer_hosts) {", ":8081 {"])(
  "serves customers in production as proved locally: %s",
  (start) => {
    expect(section(read("production"), start)).toBe(
      section(read("local"), start),
    );
  },
);
