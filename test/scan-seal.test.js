const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const net = require("node:net");
const { scanAndSeal } = require("../build/scan-seal");

test("sealing requires exact bytes, safe paths and a clean complete scan", async () => {
  const root = await fs.mkdtemp(join(tmpdir(), "codomain-seal-"));
  const quarantineRoot = join(root, "quarantine"),
    contentRoot = join(root, "content");
  await fs.mkdir(quarantineRoot);
  await fs.mkdir(contentRoot);
  let reply = "stream: OK\0";
  const server = net.createServer((socket) => {
    let bytes = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      bytes = Buffer.concat([bytes, chunk]);
      if (bytes.length >= 14 && bytes.subarray(-4).equals(Buffer.alloc(4)))
        socket.end(reply);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const data = Buffer.from("harmless text"),
    hash = createHash("sha256").update(data).digest("hex");
  const input = {
    uploadId: "1",
    operationId: "2",
    leaseToken: randomUUID(),
    storageKey: randomUUID(),
    files: [{ id: "3", path: "index.html", size: data.length, sha256: hash }],
  };
  const options = {
    quarantineRoot,
    contentRoot,
    clamHost: "127.0.0.1",
    clamPort: server.address().port,
  };
  try {
    await fs.writeFile(join(quarantineRoot, "1-3"), data);
    const sealed = await scanAndSeal(input, options);
    input.storageKey = randomUUID();
    assert.deepEqual(
      await fs.readFile(join(contentRoot, sealed.storageKey, "3")),
      data,
    );
    assert.deepEqual(
      JSON.parse(
        await fs.readFile(
          join(contentRoot, sealed.storageKey, "manifest.json"),
        ),
      ),
      sealed.manifest,
    );
    reply = "stream: Test FOUND\0";
    await assert.rejects(scanAndSeal(input, options), /Scan failed/);
    reply = "stream: OK";
    await assert.rejects(scanAndSeal(input, options), /Scan failed/);
    await assert.rejects(
      scanAndSeal(
        { ...input, files: [{ ...input.files[0], path: "../bad" }] },
        options,
      ),
      /Invalid manifest/,
    );
    await fs.writeFile(join(quarantineRoot, "1-3"), Buffer.from("bad"));
    await assert.rejects(scanAndSeal(input, options), /mismatch/);
    assert.deepEqual(await fs.readdir(contentRoot), [sealed.storageKey]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});
