import { createConnection } from "node:net";
import { once } from "node:events";

export type ScanResult = "clean" | "infected" | "unavailable";

const streamCommand = Buffer.from("zINSTREAM\0");
const endFrame = Buffer.alloc(4);
const maxReplyBytes = 1024;
const frameBytes = 64 * 1024;

export async function scanWithClamAv(
  address: { host: string; port: number },
  bytes: Buffer,
  signal: AbortSignal,
): Promise<ScanResult> {
  const socket = createConnection({ ...address, signal });
  try {
    await once(socket, "connect", { signal });
    socket.write(streamCommand);
    for (let offset = 0; offset < bytes.length; offset += frameBytes) {
      const frame = bytes.subarray(offset, offset + frameBytes);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(frame.length);
      socket.write(length);
      if (!socket.write(frame)) await once(socket, "drain", { signal });
    }
    socket.write(endFrame);

    let reply = Buffer.alloc(0);
    for await (const chunk of socket) {
      if (
        !Buffer.isBuffer(chunk) ||
        reply.length + chunk.length > maxReplyBytes
      )
        return "unavailable";
      reply = Buffer.concat([reply, chunk]);
      const end = reply.indexOf(0);
      if (end < 0) continue;
      const status = reply.subarray(0, end).toString("utf8");
      if (status === "stream: OK") return "clean";
      if (/^stream: [^\r\n]+ FOUND$/.test(status)) return "infected";
      return "unavailable";
    }
    return "unavailable";
  } catch (error) {
    if (error instanceof Error) return "unavailable";
    throw error;
  } finally {
    socket.destroy();
  }
}
