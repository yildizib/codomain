import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import { verifyUploadFile } from "../modules/content/src/infrastructure/verify-upload-file";

const manifest = (path: string, bytes: Buffer) => ({
  path,
  size: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
});

it("rejects disguised content before scanning and never treats an unavailable scanner as clean", async () => {
  const scan = vi.fn().mockResolvedValue("clean");
  const plain = Buffer.from("<html><body>Test</body></html>");
  expect(
    await verifyUploadFile(manifest("index.html", plain), plain, scan),
  ).toBe("clean");
  expect(await verifyUploadFile(manifest("fake.png", plain), plain, scan)).toBe(
    "invalid-content",
  );
  expect(await verifyUploadFile(manifest("fake.pdf", plain), plain, scan)).toBe(
    "invalid-content",
  );
  expect(
    await verifyUploadFile(manifest("settings.json", plain), plain, scan),
  ).toBe("invalid-content");
  expect(
    await verifyUploadFile(
      manifest("index.html", plain),
      Buffer.from("wrong"),
      scan,
    ),
  ).toBe("hash-mismatch");
  expect(scan).toHaveBeenCalledExactlyOnceWith(plain);
  scan.mockResolvedValueOnce("unavailable").mockResolvedValueOnce("infected");
  expect(
    await verifyUploadFile(manifest("index.html", plain), plain, scan),
  ).toBe("unavailable");
  expect(
    await verifyUploadFile(manifest("index.html", plain), plain, scan),
  ).toBe("infected");
});

it("checks supported binary and text content according to the declared path", async () => {
  const scan = vi.fn().mockResolvedValue("clean");
  const examples = [
    ["clip.wav", Buffer.from("RIFF    WAVE")],
    ["image.webp", Buffer.from("RIFF    WEBP")],
    ["movie.mp4", Buffer.from("    ftyp")],
    ["image.avif", Buffer.from("    ftypavif")],
    [
      "image.svg",
      Buffer.from(
        '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>',
      ),
    ],
    ["feed.xml", Buffer.from("<feed/>")],
    ["site.webmanifest", Buffer.from('{"name":"Site"}')],
    ["manual.pdf", Buffer.from("%PDF-1.7")],
  ] as const;
  for (const [path, data] of examples)
    expect(await verifyUploadFile(manifest(path, data), data, scan)).toBe(
      "clean",
    );
  const nul = Buffer.from("data\0");
  expect(await verifyUploadFile(manifest("file.txt", nul), nul, scan)).toBe(
    "invalid-content",
  );
  const native = Buffer.from("MZ");
  expect(
    await verifyUploadFile(manifest("unsupported.exe", native), native, scan),
  ).toBe("invalid-content");
});
