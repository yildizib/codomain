import { once } from "node:events";
import { createServer } from "node:net";
import { expect, it } from "vitest";
import { scanWithClamAv } from "../modules/content/src/infrastructure/clamav";

it("requires an explicit clean ClamAV result and treats scanner errors as unavailable", async () => {
  const input = Buffer.alloc(65_537, 0x61);
  const replies = [
    "stream: OK\0",
    "stream: Fixture FOUND\0",
    "stream: Read failed ERROR\0",
    "",
  ];
  const server = createServer((socket) => {
    let raw = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      raw = Buffer.concat([raw, chunk]);
      if (raw.length < 10 + 12 + input.length) return;
      expect(raw.subarray(0, 10).toString()).toBe("zINSTREAM\0");
      expect(raw.readUInt32BE(10)).toBe(65_536);
      expect(raw.subarray(14, 65_550)).toEqual(input.subarray(0, 65_536));
      expect(raw.readUInt32BE(65_550)).toBe(1);
      expect(raw[65_554]).toBe(input[65_536]);
      expect(raw.readUInt32BE(65_555)).toBe(0);
      const reply = replies.shift()!;
      socket.end(reply);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Expected TCP socket");
  const scanAddress = { host: "127.0.0.1", port: address.port };
  try {
    const scan = () =>
      scanWithClamAv(scanAddress, input, AbortSignal.timeout(5000));
    await expect(scan()).resolves.toBe("clean");
    await expect(scan()).resolves.toBe("infected");
    await expect(scan()).resolves.toBe("unavailable");
    await expect(scan()).resolves.toBe("unavailable");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
  await expect(
    scanWithClamAv(scanAddress, input, AbortSignal.timeout(5000)),
  ).resolves.toBe("unavailable");
});
