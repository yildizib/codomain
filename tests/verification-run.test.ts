import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let state: string;
let running: ChildProcess[];

beforeEach(() => {
  state = mkdtempSync(join(tmpdir(), "codomain-harness-test-"));
  running = [];
});

afterEach(async () => {
  for (const child of running) {
    if (child.exitCode === null && child.signalCode === null) {
      const done = once(child, "exit");
      child.kill("SIGTERM");
      await done;
    }
  }
  rmSync(state, { recursive: true, force: true });
});

function invoke(args: string[]) {
  const child = spawn(
    process.execPath,
    ["scripts/verification-run.ts", ...args],
    {
      env: { ...process.env, CODOMAIN_VERIFICATION_STATE: state },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  running.push(child);
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (text) => {
    stdout += String(text);
  });
  child.stderr.on("data", (text) => {
    stderr += String(text);
  });
  const finished = once(child, "close");
  return {
    child,
    done: async () => {
      const [code, signal] = await finished;
      return { code, signal, stdout, stderr };
    },
  };
}

function directory(): string {
  const [id] = readdirSync(state).filter((name) =>
    name.startsWith("codomain-check-"),
  );
  if (!id) throw new Error("Expected a verification ownership record.");
  return join(state, id);
}

function receipt(name: string): unknown {
  return JSON.parse(readFileSync(join(directory(), name), "utf8"));
}

it.each([0, 27])(
  "cleans run scratch and preserves command exit %i",
  async (code) => {
    const unrelated = join(state, "unrelated");
    writeFileSync(unrelated, "keep");
    const run = invoke([
      "--",
      process.execPath,
      "-e",
      `const fs = require("node:fs"); fs.writeFileSync(process.env.TMPDIR + "/fixture", "local"); process.exit(${code});`,
    ]);
    expect(await run.done()).toMatchObject({
      code,
      signal: null,
      stdout: expect.stringContaining("Verified cleanup"),
    });
    expect(receipt("result.json")).toMatchObject({ exitCode: code });
    expect(receipt("run.json")).toMatchObject({ cleanup: "verified" });
    expect(existsSync(join(directory(), "scratch"))).toBe(false);
    expect(readFileSync(unrelated, "utf8")).toBe("keep");
  },
);

it("forwards cancellation and refuses recovery while the owner is active", async () => {
  const run = invoke([
    "--",
    process.execPath,
    "-e",
    'const fs = require("node:fs"); process.on("SIGTERM", () => process.exit(0)); fs.writeFileSync(process.env.TMPDIR + "/ready", "yes"); setInterval(() => {}, 1000);',
  ]);
  await vi.waitFor(() =>
    expect(existsSync(join(directory(), "scratch", "ready"))).toBe(true),
  );
  const id = directory().split("/").at(-1);
  if (!id) throw new Error("Expected run ID.");
  const refused = await invoke(["--recover", id]).done();
  expect(refused).toMatchObject({
    code: 1,
    stderr: expect.stringContaining("active"),
  });
  run.child.kill("SIGTERM");
  expect(await run.done()).toMatchObject({ code: 143, signal: null });
  expect(receipt("result.json")).toMatchObject({
    cancelled: "SIGTERM",
    exitCode: 143,
  });
  expect(existsSync(join(directory(), "scratch"))).toBe(false);
});

it("recovers an interrupted run and rejects unsafe recovery paths", async () => {
  const unsafe = await invoke(["--recover", "../unrelated"]).done();
  expect(unsafe).toMatchObject({
    code: 1,
    stderr: expect.stringContaining("Invalid verification run ID"),
  });
  const run = invoke([
    "--",
    process.execPath,
    "-e",
    'const fs = require("node:fs"); fs.writeFileSync(process.env.TMPDIR + "/fixture", "interrupted"); process.kill(process.ppid, "SIGKILL");',
  ]);
  expect(await run.done()).toMatchObject({ signal: "SIGKILL" });
  const id = directory().split("/").at(-1);
  if (!id) throw new Error("Expected run ID.");
  expect(existsSync(join(directory(), "scratch", "fixture"))).toBe(true);
  let recovered = await invoke(["--recover", id]).done();
  if (recovered.code === 1 && recovered.stderr.includes("still active")) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    recovered = await invoke(["--recover", id]).done();
  }
  expect(recovered).toMatchObject({
    code: 0,
    stdout: expect.stringContaining("Verified interrupted-run cleanup"),
  });
  expect(receipt("result.json")).toMatchObject({ interrupted: true });
  expect(receipt("run.json")).toMatchObject({ cleanup: "verified" });
  expect(existsSync(join(directory(), "scratch"))).toBe(false);
});
