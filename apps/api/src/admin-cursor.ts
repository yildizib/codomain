const identifier =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeAdminCursor(position: { at: Date; id: string }) {
  return Buffer.from(
    JSON.stringify([position.at.toISOString(), position.id]),
  ).toString("base64url");
}

export function decodeAdminCursor(
  cursor: string | undefined,
): { at: Date; id: string } | undefined | "invalid" {
  if (cursor === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    );
    if (!Array.isArray(parsed) || parsed.length !== 2) return "invalid";
    const [iso, id] = parsed as unknown[];
    if (typeof iso !== "string" || typeof id !== "string") return "invalid";
    const at = new Date(iso);
    if (Number.isNaN(at.getTime()) || at.toISOString() !== iso)
      return "invalid";
    return identifier.test(id) ? { at, id } : "invalid";
  } catch {
    return "invalid";
  }
}
