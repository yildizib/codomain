export const trafficChunkBytes = 16 * 1024;

/**
 * Measure encoded payload bytes at the response writer. Wait for each durable
 * confirmation before handing over another chunk, even if the writer is ready.
 */
export async function streamConfirmedTraffic(
  body: AsyncIterable<Uint8Array>,
  write: (bytes: Uint8Array) => Promise<void>,
  confirm: (cumulativeBytes: bigint) => Promise<void>,
) {
  let confirmed = 0n;
  for await (const bytes of body) {
    for (
      let offset = 0;
      offset < bytes.byteLength;
      offset += trafficChunkBytes
    ) {
      const chunk = bytes.subarray(offset, offset + trafficChunkBytes);
      await write(chunk);
      confirmed += BigInt(chunk.byteLength);
      await confirm(confirmed);
    }
  }
  return confirmed;
}
