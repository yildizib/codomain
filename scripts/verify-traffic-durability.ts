import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import {
  closeSync,
  fsyncSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createServer, get } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const scratch = process.env.TMPDIR;
if (!process.env.CODOMAIN_VERIFICATION_RUN || !scratch)
  throw new Error("Run only through the disposable verification runner.");

const encoded = gzipSync(
  Buffer.from("Codomain encoded delivery\n".repeat(8_192)),
);
const first = encoded.subarray(0, Math.floor(encoded.length / 2));
const second = encoded.subarray(first.length);
const modes = ["complete", "before-write", "after-write"] as const;
type Mode = (typeof modes)[number];

function append(path: string, event: string, bytes: number) {
  const file = openSync(path, "a");
  try {
    writeFileSync(file, `${event}:${bytes}\n`);
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
}

if (process.argv[2] === "--writer") {
  const mode = modes.find((value) => value === process.argv[3]);
  const journal = process.argv[4];
  assert.ok(mode && journal);
  const server = createServer((_request, response) => {
    response.setHeader("Content-Encoding", "gzip");
    response.write(first, () => {
      append(journal, "confirmed", first.length);
      process.send?.("open");
    });
    process.once("message", () => {
      append(journal, "intent", second.length);
      if (mode === "before-write") {
        process.send?.("interruption-point");
        return;
      }
      response.write(second, () => {
        if (mode === "after-write") {
          process.send?.("interruption-point");
          return;
        }
        append(journal, "confirmed", second.length);
        response.end();
        server.close(() => process.disconnect?.());
      });
    });
  });
  server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    process.send?.(address.port);
  });
} else {
  async function observe(mode: Mode) {
    const journal = join(scratch!, `${mode}.journal`);
    const child = fork(
      fileURLToPath(import.meta.url),
      ["--writer", mode, journal],
      {
        timeout: 10_000,
        killSignal: "SIGKILL",
      },
    );
    const exited = once(child, "exit");
    try {
      const [port] = await once(child, "message");
      assert.equal(typeof port, "number");
      const open = once(child, "message");
      let bytes = 0;
      let resolveFirst: () => void = () => undefined;
      let resolveLast: () => void = () => undefined;
      const receivedFirst = new Promise<void>((resolve) => {
        resolveFirst = resolve;
      });
      const receivedLast = new Promise<void>((resolve) => {
        resolveLast = resolve;
      });
      const request = get({
        port,
        host: "127.0.0.1",
        signal: AbortSignal.timeout(8_000),
      });
      const [response] = (await once(request, "response")) as [
        import("node:http").IncomingMessage,
      ];
      assert.equal(response.headers["content-encoding"], "gzip");
      const ended = new Promise<void>((resolve) => {
        response.on("end", resolve);
        response.on("aborted", resolve);
        response.on("error", resolve);
      });
      response.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes >= first.length) resolveFirst();
        if (bytes === encoded.length) resolveLast();
      });
      assert.equal((await open)[0], "open");
      await receivedFirst;
      assert.equal(bytes, first.length);
      assert.equal(response.complete, false);
      assert.equal(
        readFileSync(journal, "utf8"),
        `confirmed:${first.length}\n`,
      );
      const next = mode === "complete" ? undefined : once(child, "message");
      child.send("continue");
      if (next) {
        assert.equal((await next)[0], "interruption-point");
        if (mode === "after-write") await receivedLast;
        child.kill("SIGKILL");
      }
      await ended;
      const [code, signal] = await exited;
      if (mode === "complete") assert.equal(code, 0);
      else assert.equal(signal, "SIGKILL");
      return { bytes, journal: readFileSync(journal, "utf8") };
    } finally {
      if (child.exitCode === null && child.signalCode === null)
        child.kill("SIGKILL");
    }
  }

  const complete = await observe("complete");
  const before = await observe("before-write");
  const after = await observe("after-write");
  assert.equal(complete.bytes, encoded.length);
  assert.ok(complete.journal.endsWith(`confirmed:${second.length}\n`));
  assert.equal(before.bytes, first.length);
  assert.equal(after.bytes, encoded.length);
  assert.equal(before.journal, after.journal);
  console.log(
    `PASS: ${first.length} encoded bytes were durable before response completion.`,
  );
  console.log(
    `PASS: closed normally with ${complete.bytes} encoded bytes confirmed.`,
  );
  console.log(
    `PASS: forced stops left identical durable state with ${before.bytes} versus ${after.bytes} bytes observed by the client (${second.length} unresolved bytes).`,
  );
}
