export function readIdentityRuntime(env: NodeJS.ProcessEnv) {
  const key = env.CODOMAIN_IDENTITY_KEY;
  if (!key) return undefined;
  if (!/^[a-fA-F0-9]{64}$/.test(key)) {
    throw new Error(
      "CODOMAIN_IDENTITY_KEY must be a 256-bit hexadecimal value.",
    );
  }
  const origin = env.CODOMAIN_PANEL_ORIGIN;
  if (!origin)
    throw new Error("CODOMAIN_PANEL_ORIGIN is required for identity.");
  const parsed = new URL(origin);
  const local =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (
    parsed.origin !== origin ||
    (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:"))
  ) {
    throw new Error(
      "Identity requires an exact HTTPS panel origin (HTTP is local-only).",
    );
  }
  const redisHost = env.CODOMAIN_REDIS_HOST;
  if (!redisHost)
    throw new Error("CODOMAIN_REDIS_HOST is required for identity.");
  return { key: Buffer.from(key, "hex"), panelOrigin: origin, redisHost };
}
