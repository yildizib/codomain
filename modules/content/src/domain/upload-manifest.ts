export const uploadDefaults = {
  fileBytes: 25_000_000,
  batchBytes: 100_000_000,
  batchFiles: 250,
  draftFiles: 5_000,
  preflightSeconds: 5 * 60,
  processingSeconds: 30 * 60,
} as const;

const supportedExtensions = new Set([
  "html",
  "htm",
  "css",
  "js",
  "mjs",
  "json",
  "xml",
  "txt",
  "csv",
  "webmanifest",
  "jpg",
  "jpeg",
  "png",
  "gif",
  "webp",
  "avif",
  "svg",
  "ico",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "pdf",
  "doc",
  "docx",
  "zip",
  "mp4",
  "webm",
  "mp3",
  "wav",
  "ogg",
]);

export interface ManifestFile {
  path: string;
  size: number;
  sha256: string;
}

export interface ManifestViolation {
  index?: number;
  path?: string;
  code: string;
  remedy: string;
}

function isRelativeFilePath(path: string): boolean {
  if (path === ".well-known/security.txt") return true;
  const segments = path.split("/");
  return (
    path.length <= 1024 &&
    segments.length <= 21 &&
    segments.every(
      (segment) =>
        segment.length <= 255 &&
        !segment.startsWith(".") &&
        /^[a-zA-Z0-9._-]+$/.test(segment),
    )
  );
}

function extensionOf(path: string): string {
  const filename = path.slice(path.lastIndexOf("/") + 1);
  const separator = filename.lastIndexOf(".");
  return separator < 0 ? "" : filename.slice(separator + 1).toLowerCase();
}

export function validateUploadManifest(
  inputs: readonly unknown[],
  disabledExtensions: ReadonlySet<string> = new Set(),
  limits: {
    fileBytes: number;
    batchBytes: number;
    batchFiles: number;
  } = uploadDefaults,
) {
  const files: ManifestFile[] = [];
  const violations: ManifestViolation[] = [];
  const seenPaths = new Set<string>();
  const hashSizes = new Map<string, number>();
  let batchBytes = 0;
  if (inputs.length === 0 || inputs.length > limits.batchFiles)
    violations.push({
      code: "batch-file-count",
      remedy: `Supply between 1 and ${limits.batchFiles} files.`,
    });

  inputs.forEach((input, index) => {
    const countBefore = violations.length;
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      violations.push({
        index,
        code: "invalid-file",
        remedy: "Supply a file with path, size and SHA-256.",
      });
      return;
    }
    const { path, size, sha256 } = input as Record<string, unknown>;
    const issue = (code: string, remedy: string) =>
      violations.push({
        index,
        ...(typeof path === "string" ? { path } : {}),
        code,
        remedy,
      });
    if (
      Object.keys(input).some(
        (field) => field !== "path" && field !== "size" && field !== "sha256",
      )
    )
      issue("unknown-file-field", "Use only path, size and sha256 fields.");
    if (typeof path !== "string" || !isRelativeFilePath(path)) {
      issue(
        "invalid-path",
        "Use a relative ASCII path within the depth and length limits, without hidden segments.",
      );
    } else {
      const extension = extensionOf(path);
      if (
        !supportedExtensions.has(extension) ||
        disabledExtensions.has(extension)
      )
        issue("unsupported-type", "Choose an allowed file extension.");
      if (seenPaths.has(path))
        issue("duplicate-path", "List each case-sensitive path once.");
      seenPaths.add(path);
    }
    if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0) {
      issue("invalid-size", "Supply a non-negative integer byte size.");
    } else {
      batchBytes += size;
      if (size > limits.fileBytes)
        issue(
          "file-too-large",
          `Keep each file at or below ${limits.fileBytes} bytes.`,
        );
    }
    if (typeof sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(sha256)) {
      issue(
        "invalid-sha256",
        "Supply the 64 hexadecimal digits of the SHA-256 digest.",
      );
    } else if (
      typeof size === "number" &&
      Number.isSafeInteger(size) &&
      size >= 0
    ) {
      const hash = sha256.toLowerCase();
      const original = hashSizes.get(hash);
      if (original !== undefined && original !== size)
        issue(
          "hash-size-mismatch",
          "Check the file bytes, size and digest before retrying.",
        );
      else hashSizes.set(hash, size);
    }
    if (
      countBefore === violations.length &&
      typeof path === "string" &&
      typeof size === "number" &&
      typeof sha256 === "string"
    )
      files.push({ path, size, sha256: sha256.toLowerCase() });
  });
  if (batchBytes > limits.batchBytes)
    violations.push({
      code: "batch-too-large",
      remedy: `Split the manifest into batches at or below ${limits.batchBytes} bytes.`,
    });
  return violations.length
    ? ({ status: "invalid-manifest", violations } as const)
    : ({ status: "valid", files } as const);
}
