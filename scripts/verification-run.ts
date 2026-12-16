import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  existsSync,
  readFileSync,
  realpathSync,
  rmSync,
  rmdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { constants, homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const imageLabel = "org.codomain.verification.run";
const projectLabel = "com.docker.compose.project";
const validId = /^codomain-check-[a-f0-9]{32}$/;

interface Run {
  id: string;
  owner: number;
  group: number | null;
  daemon: string | null;
  cleanup: "pending" | "verified";
}

function docker(args: string[]): string {
  try {
    return execFileSync("docker", args, {
      encoding: "utf8",
      timeout: 60_000,
    }).trim();
  } catch {
    throw new Error(
      `Docker verification command failed: ${args.slice(0, 2).join(" ")}`,
    );
  }
}

function signal(target: number, action: NodeJS.Signals | 0): boolean {
  try {
    process.kill(target, action);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
    throw error;
  }
}

function stateRoot(): string {
  const root = resolve(
    process.env.CODOMAIN_VERIFICATION_STATE ??
      join(homedir(), ".local", "state", "codomain", "verification"),
  );
  mkdirSync(root, { recursive: true, mode: 0o700 });
  return realpathSync(root);
}

function writeRun(directory: string, run: Run): void {
  const pending = join(directory, "run.pending");
  writeFileSync(pending, `${JSON.stringify(run)}\n`, { mode: 0o600 });
  renameSync(pending, join(directory, "run.json"));
}

function readRun(directory: string, id: string): Run {
  const raw: unknown = JSON.parse(
    readFileSync(join(directory, "run.json"), "utf8"),
  );
  if (
    !raw ||
    typeof raw !== "object" ||
    !("id" in raw) ||
    raw.id !== id ||
    !("owner" in raw) ||
    typeof raw.owner !== "number" ||
    !Number.isSafeInteger(raw.owner) ||
    raw.owner <= 1 ||
    !("group" in raw) ||
    !(
      raw.group === null ||
      (typeof raw.group === "number" &&
        Number.isSafeInteger(raw.group) &&
        raw.group > 1)
    ) ||
    !("daemon" in raw) ||
    !(
      raw.daemon === null ||
      (typeof raw.daemon === "string" && raw.daemon !== "")
    ) ||
    !("cleanup" in raw) ||
    (raw.cleanup !== "pending" && raw.cleanup !== "verified")
  ) {
    throw new Error("Invalid verification ownership record.");
  }
  return {
    id,
    owner: raw.owner,
    group: raw.group,
    daemon: raw.daemon,
    cleanup: raw.cleanup,
  };
}

function cleanupDocker(run: Run): void {
  if (docker(["info", "--format", "{{.ID}}"]) !== run.daemon) {
    throw new Error("Docker daemon differs from the run ownership record.");
  }
  const list = (kind: string, label: string) =>
    docker([
      kind,
      "ls",
      ...(kind === "container" ? ["--all"] : []),
      "--filter",
      `label=${label}=${run.id}`,
      "--quiet",
    ])
      .split("\n")
      .filter(Boolean);
  for (const id of list("container", projectLabel)) {
    docker(["container", "stop", "--time", "10", id]);
    docker(["container", "rm", id]);
  }
  for (const kind of ["network", "volume"]) {
    for (const id of list(kind, projectLabel)) docker([kind, "rm", id]);
  }
  for (const name of ["workspace", "scanner", "web", "api", "mcp", "worker"]) {
    const tag = `${run.id}-${name}:local`;
    const matching = docker([
      "image",
      "ls",
      "--filter",
      `label=${imageLabel}=${run.id}`,
      "--filter",
      `reference=${tag}`,
      "--quiet",
    ]);
    if (matching) docker(["image", "rm", tag]);
  }
  if (
    ["container", "network", "volume"].some(
      (kind) => list(kind, projectLabel).length,
    ) ||
    list("image", imageLabel).length
  ) {
    throw new Error("Owned Docker resources remain after cleanup.");
  }
}

function cleanup(directory: string, run: Run): void {
  if (run.group && signal(-run.group, 0))
    throw new Error("Verification process group is still active.");
  if (run.daemon) cleanupDocker(run);
  rmSync(join(directory, "scratch"), { recursive: true, force: true });
  writeRun(directory, { ...run, cleanup: "verified" });
}

async function stopRemaining(group: number): Promise<void> {
  if (!signal(-group, "SIGTERM")) return;
  for (let attempt = 0; attempt < 20; attempt++) {
    if (!signal(-group, 0)) return;
    await delay(50);
  }
  signal(-group, "SIGKILL");
  for (let attempt = 0; attempt < 20; attempt++) {
    if (!signal(-group, 0)) return;
    await delay(50);
  }
  throw new Error("Owned process group did not exit.");
}

async function verify(command: string[], withDocker: boolean): Promise<void> {
  const [executable, ...args] = command;
  if (!executable) throw new Error("Pass a verification command after --.");
  const daemon = withDocker ? docker(["info", "--format", "{{.ID}}"]) : null;
  const id = `codomain-check-${randomUUID().replaceAll("-", "")}`;
  const directory = join(stateRoot(), id);
  const scratch = join(directory, "scratch");
  const run: Run = {
    id,
    owner: process.pid,
    group: null,
    daemon,
    cleanup: "pending",
  };
  mkdirSync(directory, { mode: 0o700 });
  mkdirSync(scratch, { mode: 0o700 });
  writeRun(directory, run);
  console.log(`Verification run: ${id}`);

  let cancelled: NodeJS.Signals | undefined;
  let escalation: NodeJS.Timeout | undefined;
  const cancel = (reason: NodeJS.Signals) => {
    cancelled ??= reason;
    if (!run.group || escalation) return;
    signal(-run.group, reason);
    escalation = setTimeout(() => {
      if (run.group) signal(-run.group, "SIGKILL");
    }, 5000);
    escalation.unref();
  };
  const interrupt = () => cancel("SIGINT");
  const terminate = () => cancel("SIGTERM");
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", terminate);
  let exitCode = 1;
  try {
    const child = spawn(
      "/bin/sh",
      [
        "-c",
        'IFS= read -r start && [ "$start" = start ] && exec "$@"',
        "verification",
        executable,
        ...args,
      ],
      {
        detached: true,
        stdio: ["pipe", "inherit", "inherit"],
        env: {
          ...process.env,
          TMPDIR: scratch,
          TMP: scratch,
          TEMP: scratch,
          CODOMAIN_VERIFICATION_RUN: id,
          COMPOSE_PROJECT_NAME: id,
        },
      },
    );
    child.stdin.on("error", () => undefined);
    exitCode = await new Promise<number>((accept, reject) => {
      child.once("error", reject);
      child.once("exit", (code, reason) => {
        accept(code ?? (reason ? 128 + constants.signals[reason] : 1));
      });
      child.once("spawn", () => {
        try {
          if (!child.pid) throw new Error("Verification process has no PID.");
          run.group = child.pid;
          writeRun(directory, run);
          if (cancelled) {
            cancel(cancelled);
            child.stdin.end();
          } else {
            child.stdin.end("start\n");
          }
        } catch (error) {
          child.stdin.end();
          reject(error);
        }
      });
    });
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", terminate);
    if (escalation) clearTimeout(escalation);
    if (cancelled) exitCode = 128 + constants.signals[cancelled];
    process.exitCode = exitCode;
    writeFileSync(
      join(directory, "result.json"),
      `${JSON.stringify({ exitCode, cancelled: cancelled ?? null })}\n`,
      { mode: 0o600 },
    );
    if (run.group) await stopRemaining(run.group);
    cleanup(directory, run);
    console.log(`Verified cleanup: ${id}; exit ${exitCode}`);
  }
}

function recover(id: string): void {
  if (!validId.test(id)) throw new Error("Invalid verification run ID.");
  const directory = join(stateRoot(), id);
  if (realpathSync(directory) !== directory)
    throw new Error("Verification run path is not owned.");
  const lock = join(directory, "recovery.lock");
  mkdirSync(lock, { mode: 0o700 });
  try {
    const run = readRun(directory, id);
    if (run.cleanup === "verified") return;
    if (signal(run.owner, 0) || (run.group && signal(-run.group, 0))) {
      throw new Error(
        "Refusing recovery while the previous owner or process group is active.",
      );
    }
    const result = join(directory, "result.json");
    if (!existsSync(result)) {
      writeFileSync(result, `${JSON.stringify({ interrupted: true })}\n`, {
        mode: 0o600,
      });
    }
    cleanup(directory, run);
    console.log(`Verified interrupted-run cleanup: ${id}`);
  } finally {
    rmdirSync(lock);
  }
}

try {
  const args = process.argv.slice(2);
  if (args[0] === "--recover" && args[1] && args.length === 2) recover(args[1]);
  else if (args[0] === "--docker" && args[1] === "--")
    await verify(args.slice(2), true);
  else if (args[0] === "--") await verify(args.slice(1), false);
  else
    throw new Error(
      "Usage: verification-run.ts [--docker] -- command ... | --recover ID",
    );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Verification harness failed.",
  );
  process.exitCode ||= 1;
}
