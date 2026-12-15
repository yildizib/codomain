interface HttpApplication {
  enableShutdownHooks(): unknown;
  listen(port: number, host: string): Promise<unknown>;
  close(): Promise<void>;
}

export function readPort(value: string): number {
  const port = Number(value);
  if (
    !/^\d+$/.test(value) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error("PORT must be an integer from 1 to 65535.");
  }
  return port;
}

export async function startHttpProcess(
  create: () => Promise<HttpApplication>,
  defaultPort: number,
): Promise<void> {
  const port = readPort(process.env.PORT ?? String(defaultPort));
  const app = await create();
  try {
    app.enableShutdownHooks();
    await app.listen(port, "0.0.0.0");
  } catch (error) {
    await app.close();
    throw error;
  }
}
