import { createHash } from "node:crypto";
import { extname } from "node:path";
import type { ManifestFile } from "../domain/upload-manifest.js";
import type { ScanResult } from "./clamav.js";

const textExtensions = new Set([
  "htm",
  "html",
  "css",
  "js",
  "mjs",
  "json",
  "xml",
  "txt",
  "csv",
  "webmanifest",
  "svg",
]);
const prefixes: Readonly<Record<string, readonly string[]>> = {
  jpg: ["ffd8ff"],
  jpeg: ["ffd8ff"],
  png: ["89504e470d0a1a0a"],
  gif: ["474946383761", "474946383961"],
  ico: ["00000100"],
  woff: ["774f4646"],
  woff2: ["774f4632"],
  ttf: ["00010000", "74727565"],
  otf: ["4f54544f"],
  pdf: ["255044462d"],
  doc: ["d0cf11e0a1b11ae1"],
  zip: ["504b0304", "504b0506"],
  docx: ["504b0304"],
  webm: ["1a45dfa3"],
  mp3: ["494433", "fffb", "fff3", "fff2"],
  ogg: ["4f676753"],
};

function isPermittedContent(path: string, bytes: Buffer): boolean {
  const extension = extname(path).slice(1).toLowerCase();
  const prefix = bytes.subarray(0, 16).toString("hex");
  if (Object.hasOwn(prefixes, extension))
    return (
      prefixes[extension]?.some((value) => prefix.startsWith(value)) === true
    );
  switch (extension) {
    case "wav":
    case "webp":
      return (
        bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) ===
          (extension === "wav" ? "WAVE" : "WEBP")
      );
    case "mp4":
      return bytes.toString("ascii", 4, 8) === "ftyp";
    case "avif":
      return (
        bytes.toString("ascii", 4, 8) === "ftyp" &&
        ["avif", "avis"].includes(bytes.toString("ascii", 8, 12))
      );
    case "eot":
      return bytes.length >= 82 && bytes.readUInt16LE(34) === 0x504c;
  }
  if (!textExtensions.has(extension) || bytes.includes(0)) return false;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (extension === "json" || extension === "webmanifest") JSON.parse(text);
    if (extension === "svg")
      return /^\s*(?:(?:<\?xml[^>]*\?>|<!--[\s\S]*?-->)\s*)*<svg(?:\s|\/?>)/i.test(
        text,
      );
    if (extension === "xml") return /^\s*</.test(text);
    return true;
  } catch (error) {
    if (error instanceof TypeError || error instanceof SyntaxError)
      return false;
    throw error;
  }
}

export async function verifyUploadFile(
  file: ManifestFile,
  bytes: Buffer,
  scan: (bytes: Buffer) => Promise<ScanResult>,
) {
  if (
    bytes.length !== file.size ||
    createHash("sha256").update(bytes).digest("hex") !== file.sha256
  )
    return "hash-mismatch";
  if (!isPermittedContent(file.path, bytes)) return "invalid-content";
  return scan(bytes);
}
