import { TextDecoder } from "node:util";

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function manifestName(raw: Buffer): string {
  let name: string;
  try {
    name = decoder.decode(raw);
  } catch {
    throw new Error("Invalid payload path");
  }
  if (
    !Buffer.from(name, "utf8").equals(raw) ||
    !name ||
    name === "." ||
    name === ".." ||
    /[\\/\0]/.test(name)
  )
    throw new Error("Invalid payload path");
  return name;
}

export function registerManifestPath(seen: Set<string>, key: string): void {
  if (seen.has(key)) throw new Error("Duplicate payload path");
  seen.add(key);
}
