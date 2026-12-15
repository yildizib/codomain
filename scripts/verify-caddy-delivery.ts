import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, openSync, truncateSync, writeFileSync } from "node:fs";
import { get, type IncomingMessage } from "node:http";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { gunzipSync } from "node:zlib";

const run = process.env.CODOMAIN_VERIFICATION_RUN;
const scratch = process.env.TMPDIR;
if (!run || !/^codomain-check-[a-f0-9]{32}$/.test(run) || !scratch) {
  throw new Error("Run this fixture through verification-run.ts --docker.");
}

function command(
  executable: string,
  args: string[],
  env = process.env,
): string {
  return execFileSync(executable, args, {
    encoding: "utf8",
    env,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  }).trim();
}

function docker(...args: string[]): string {
  return command("docker", args);
}

const composePlugin =
  spawnSync("docker", ["compose", "version"], {
    stdio: "ignore",
  }).status === 0;
const config: unknown = JSON.parse(
  command(
    composePlugin ? "docker" : "docker-compose",
    [
      ...(composePlugin ? ["compose"] : []),
      "-p",
      run,
      "-f",
      "deployment/local/compose.yml",
      "config",
      "--format",
      "json",
    ],
    { ...process.env, CODOMAIN_DB_PASSWORD: randomBytes(24).toString("hex") },
  ),
);
assert.ok(config && typeof config === "object" && "services" in config);
const services = config.services;
assert.ok(services && typeof services === "object" && "caddy" in services);
const caddy = services.caddy;
assert.ok(caddy && typeof caddy === "object" && "image" in caddy);
assert.ok(
  typeof caddy.image === "string" && /@sha256:[a-f0-9]{64}$/.test(caddy.image),
);

const original = Buffer.from("Codomain delivery fixture\n".repeat(4096));
const largeBytes = 64 * 1024 * 1024;
writeFileSync(join(scratch, "payload.txt"), original);
const largeFile = join(scratch, "large.bin");
closeSync(openSync(largeFile, "wx"));
truncateSync(largeFile, largeBytes);
writeFileSync(
  join(scratch, "Caddyfile"),
  `{
  auto_https off
  admin off
}
:8080 {
  log {
    output stdout
    format json
  }
  root * /fixture
  encode gzip
  file_server
}
`,
);

const container = docker(
  "run",
  "-d",
  "--name",
  `${run}-caddy`,
  "--label",
  `com.docker.compose.project=${run}`,
  "--publish",
  "127.0.0.1::8080",
  "--mount",
  `type=bind,source=${scratch},target=/fixture,readonly`,
  caddy.image,
  "caddy",
  "run",
  "--config",
  "/fixture/Caddyfile",
  "--adapter",
  "caddyfile",
);
function loopbackAddress(): string {
  const address = docker("port", container, "8080/tcp");
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  return address;
}

let address = loopbackAddress();

function response(
  path: string,
  headers: Record<string, string> = {},
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const request = get(
      `http://${address}${path}`,
      { headers, agent: false },
      resolve,
    );
    request.on("error", reject);
    request.setTimeout(5000, () =>
      request.destroy(new Error(`Timed out: ${path}`)),
    );
  });
}

async function read(path: string, headers?: Record<string, string>) {
  const incoming = await response(path, headers);
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) {
    assert.ok(Buffer.isBuffer(chunk));
    chunks.push(chunk);
  }
  return {
    status: incoming.statusCode,
    headers: incoming.headers,
    body: Buffer.concat(chunks),
  };
}

async function until<T>(
  getValue: () => T | undefined | Promise<T | undefined>,
  message: string,
): Promise<T> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const value = await getValue();
    if (value !== undefined) return value;
    await delay(150);
  }
  throw new Error(message);
}

function sizeLogged(path: string): number | undefined {
  for (const line of docker("logs", container).split("\n")) {
    if (!line.startsWith("{")) continue;
    const event: unknown = JSON.parse(line);
    if (!event || typeof event !== "object" || !("request" in event)) continue;
    const request = event.request;
    if (
      request &&
      typeof request === "object" &&
      "uri" in request &&
      request.uri === path
    ) {
      assert.ok("size" in event && typeof event.size === "number");
      return event.size;
    }
  }
}

function loggedSize(path: string): Promise<number> {
  return until(() => sizeLogged(path), `No Caddy access log for ${path}`);
}

async function holdTransfer(path: string) {
  const incoming = await response(path);
  assert.equal(incoming.statusCode, 200);
  const firstBytes = await new Promise<number>((resolve, reject) => {
    incoming.once("error", reject);
    incoming.once("data", (chunk: Buffer) => {
      incoming.pause();
      resolve(chunk.length);
    });
  });
  assert.ok(firstBytes > 0 && firstBytes < largeBytes);
  return { incoming, firstBytes };
}

async function waitForCaddy(path: string): Promise<void> {
  await until(async () => {
    try {
      return (await read(path)).status === 200 ? true : undefined;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ECONNREFUSED" && code !== "ECONNRESET") throw error;
    }
  }, `Caddy did not become ready: ${path}`);
}

await waitForCaddy("/payload.txt?ready");

const compressed = await read("/payload.txt?gzip", {
  "Accept-Encoding": "gzip",
});
assert.equal(compressed.status, 200);
assert.equal(compressed.headers["content-encoding"], "gzip");
assert.deepEqual(gunzipSync(compressed.body), original);
assert.equal(await loggedSize("/payload.txt?gzip"), compressed.body.length);
const range = await read("/payload.txt?range", { Range: "bytes=12-71" });
assert.equal(range.status, 206);
assert.equal(range.headers["content-range"], `bytes 12-71/${original.length}`);
assert.deepEqual(range.body, original.subarray(12, 72));
assert.equal(await loggedSize("/payload.txt?range"), range.body.length);
const etag = range.headers.etag;
assert.equal(typeof etag, "string");
assert.ok(etag);
const cached = await read("/payload.txt?conditional", {
  "If-None-Match": etag,
});
assert.equal(cached.status, 304);
assert.equal(cached.body.length, 0);
assert.equal(await loggedSize("/payload.txt?conditional"), 0);
console.log(
  `PASS: Caddy ${caddy.image}; gzip ${compressed.body.length}/${original.length} bytes, Range ${range.body.length}, conditional 0`,
);

const partialPath = "/large.bin?disconnect";
const partial = await holdTransfer(partialPath);
try {
  const peers = ["/payload.txt?peer-a", "/payload.txt?peer-b"];
  for (const result of await Promise.all(peers.map((path) => read(path)))) {
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, original);
  }
  for (const path of peers)
    assert.equal(await loggedSize(path), original.length);
  assert.equal(
    sizeLogged(partialPath),
    undefined,
    "Completed access logs cannot meter the open transfer",
  );
} finally {
  partial.incoming.destroy();
}
const partialBytes = await loggedSize(partialPath);
assert.ok(partialBytes >= partial.firstBytes && partialBytes < largeBytes);
console.log(
  `PASS: two peers completed while the transfer had no log; disconnect logged ${partialBytes}/${largeBytes} bytes (client read ${partial.firstBytes})`,
);

const killedPath = "/large.bin?process-kill";
const killed = await holdTransfer(killedPath);
try {
  assert.equal(sizeLogged(killedPath), undefined);
  docker("kill", container);
} finally {
  killed.incoming.destroy();
}
docker("start", container);
address = loopbackAddress();
await waitForCaddy("/payload.txt?after-restart");
assert.equal(await loggedSize("/payload.txt?after-restart"), original.length);
assert.equal(sizeLogged(killedPath), undefined);
console.log(
  "PASS: serving resumed after restart; the killed in-flight transfer produced no completed access record",
);
