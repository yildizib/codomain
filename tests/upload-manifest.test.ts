import { expect, it } from "vitest";
import { measureStorageGrowth } from "../modules/content/src/domain/storage-growth";
import {
  uploadDefaults,
  validateUploadManifest,
} from "../modules/content/src/domain/upload-manifest";

const first = "a".repeat(64);
const second = "b".repeat(64);
const html = { path: "index.html", size: 10, sha256: first };

it("accepts case-sensitive relative paths and the one approved hidden file", () => {
  const maxDepth = "d/".repeat(20) + "index.html";
  expect(
    validateUploadManifest([
      html,
      { ...html, path: "Index.html", sha256: first.toUpperCase() },
      { ...html, path: ".well-known/security.txt" },
      { ...html, path: maxDepth },
    ]),
  ).toEqual({
    status: "valid",
    files: [
      html,
      { ...html, path: "Index.html" },
      { ...html, path: ".well-known/security.txt" },
      { ...html, path: maxDepth },
    ],
  });
});

it("reports all detectable path, type, size and digest violations in one result", () => {
  const result = validateUploadManifest(
    [
      html,
      html,
      { ...html, path: "../escape.html", sha256: "wrong" },
      { ...html, path: "/absolute.html", size: -1 },
      { ...html, path: "folder/.secret.txt" },
      { ...html, path: "index.html\n" },
      { ...html, path: `${"d/".repeat(21)}index.html` },
      { ...html, path: `${"x".repeat(255)}.html` },
      {
        ...html,
        path: "res.exe",
        size: uploadDefaults.fileBytes + 1,
        sha256: second,
      },
      { ...html, path: "image.svg", unexpected: true },
      { ...html, path: "another.htm", size: 11 },
      [],
    ],
    new Set(["svg"]),
  );
  expect(result.status).toBe("invalid-manifest");
  if (result.status !== "invalid-manifest")
    throw new Error("Expected rejection");
  expect(result.violations.map(({ index, code }) => [index, code])).toEqual([
    [1, "duplicate-path"],
    [2, "invalid-path"],
    [2, "invalid-sha256"],
    [3, "invalid-path"],
    [3, "invalid-size"],
    [4, "invalid-path"],
    [5, "invalid-path"],
    [6, "invalid-path"],
    [7, "invalid-path"],
    [8, "unsupported-type"],
    [8, "file-too-large"],
    [9, "unknown-file-field"],
    [9, "unsupported-type"],
    [10, "hash-size-mismatch"],
    [11, "invalid-file"],
  ]);
  expect(result.violations.every(({ remedy }) => remedy.length > 0)).toBe(true);
});

it("applies the file count and declared byte limits independently", () => {
  expect(validateUploadManifest([])).toMatchObject({
    violations: [{ code: "batch-file-count" }],
  });
  const large = Array.from({ length: 5 }, (_, index) => ({
    ...html,
    path: `${index}.html`,
    size: uploadDefaults.fileBytes,
  }));
  expect(validateUploadManifest(large)).toMatchObject({
    violations: [{ code: "batch-too-large" }],
  });
  expect(validateUploadManifest(large.slice(1))).toMatchObject({
    status: "valid",
  });
});

it("credits only last-reference removals per scope and counts a repeated new hash once", () => {
  const incoming = { ...html, sha256: second };
  const originals = new Map([[html.path, first]]);
  const newFiles = [incoming, { ...incoming, path: "copy.html" }];
  expect(
    measureStorageGrowth(
      newFiles,
      originals,
      new Map([[first, { size: 10, account: 1, site: 1 }]]),
    ),
  ).toEqual({ account: 0, site: 0 });
  expect(
    measureStorageGrowth(
      newFiles,
      originals,
      new Map([[first, { size: 10, account: 2, site: 1 }]]),
    ),
  ).toEqual({ account: 10, site: 0 });
  expect(
    measureStorageGrowth(
      newFiles,
      originals,
      new Map([[first, { size: 10, account: 2, site: 2 }]]),
    ),
  ).toEqual({ account: 10, site: 10 });
  expect(
    measureStorageGrowth(
      [html],
      originals,
      new Map([[first, { size: 10, account: 1, site: 1 }]]),
    ),
  ).toEqual({ account: 0, site: 0 });
  expect(
    measureStorageGrowth(
      newFiles,
      originals,
      new Map([
        [first, { size: 10, account: 1, site: 1 }],
        [second, { size: 10, account: 1, site: 0 }],
      ]),
    ),
  ).toEqual({ account: -10, site: 0 });
});
