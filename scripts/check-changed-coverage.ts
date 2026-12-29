import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "origin/develop";
const target = process.argv[3] ?? "HEAD";
const compareIndex = target === "--index";
const mergeBase = execFileSync(
  "git",
  ["merge-base", base, compareIndex ? "HEAD" : target],
  {
    encoding: "utf8",
  },
).trim();
const diff = execFileSync(
  "git",
  [
    "-c",
    "core.quotePath=false",
    "diff",
    "--find-renames",
    "--unified=0",
    ...(compareIndex ? ["--cached", mergeBase] : [mergeBase, target]),
    "--",
    "apps",
    "contracts",
    "modules",
    "packages",
  ],
  // A large change easily passes the 1 MiB default.
  { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
);

const report = new Map<string, Map<number, number>>();
let current: Map<number, number> | undefined;
for (const line of readFileSync("coverage/lcov.info", "utf8").split("\n")) {
  if (line.startsWith("SF:")) {
    current = new Map();
    report.set(line.slice(3), current);
  } else if (line.startsWith("DA:")) {
    const [number, hits] = line.slice(3).split(",");
    current?.set(Number(number), Number(hits));
  } else if (line === "end_of_record") {
    current = undefined;
  }
}

const changed = new Map<string, Set<number>>();
let path: string | undefined;
for (const line of diff.split("\n")) {
  if (line.startsWith("+++ ")) {
    const filename = line.slice(4).replace(/^b\//, "").replace(/\t$/, "");
    const production =
      /^(?:apps\/[^/]+\/(?:src|app)|(?:modules|packages)\/[^/]+\/src|contracts\/src)\/.*\.tsx?$/.test(
        filename,
      );
    path =
      production &&
      !filename.startsWith("contracts/src/generated/") &&
      !/\.(?:test|spec|d)\.tsx?$/.test(filename)
        ? filename
        : undefined;
  } else if (path && line.startsWith("@@ ")) {
    const range = /\+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!range) throw new Error(`Could not parse diff hunk for ${path}`);
    const lines = changed.get(path) ?? new Set<number>();
    const start = Number(range[1]);
    const end = start + Number(range[2] ?? 1);
    for (let number = start; number < end; number++) lines.add(number);
    if (lines.size) changed.set(path, lines);
  }
}

let covered = 0;
let executable = 0;
for (const [file, lines] of changed) {
  const measured = report.get(file);
  if (!measured) {
    console.error(`Missing source coverage record for ${file}`);
    process.exitCode = 1;
    continue;
  }
  for (const line of lines) {
    const hits = measured.get(line);
    if (hits === undefined) continue;
    executable++;
    if (hits > 0) covered++;
  }
}
console.log(
  `Changed executable production lines: ${covered}/${executable}${executable ? ` (${(100 * covered) / executable}%)` : " (N/A)"}`,
);
if (covered * 100 < executable * 80) process.exitCode = 1;
