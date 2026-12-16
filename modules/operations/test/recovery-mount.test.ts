import { beforeEach, expect, it, vi } from "vitest";
import {
  verifyRecoveryNfsMount,
  withRecoveryNfsMount,
} from "../src/infrastructure/recovery-mount";

const fs = vi.hoisted(() => ({
  readFile: vi.fn<(path: string, encoding: string) => Promise<string>>(),
  realpath: vi.fn<(path: string) => Promise<string>>(),
  statfs: vi.fn<(path: string) => Promise<{ type: number }>>(),
  open: vi.fn<
    (
      path: string,
      flags: number,
    ) => Promise<{ fd: number; close: () => Promise<void> }>
  >(),
}));
vi.mock("node:fs/promises", () => fs);

const directory = "/var/lib/recovery ledger";
const encoded = "/var/lib/recovery\\040ledger";
const mount = (path: string, filesystem: string) =>
  `123 10 0:86 / ${path} rw,relatime - ${filesystem} source rw`;

beforeEach(() => {
  vi.resetAllMocks();
  fs.realpath.mockResolvedValue(directory);
  fs.statfs.mockResolvedValue({ type: 0x6969 });
});

it.each(["nfs", "nfs4"])(
  "accepts a verified exact %s destination after resolving its path",
  async (filesystem) => {
    fs.readFile.mockResolvedValueOnce(mount(encoded, filesystem));
    await expect(
      verifyRecoveryNfsMount("/configured/ledger"),
    ).resolves.toBeUndefined();
    expect(fs.realpath).toHaveBeenCalledExactlyOnceWith("/configured/ledger");
    expect(fs.statfs).toHaveBeenCalledExactlyOnceWith(directory);
  },
);

it.each([
  mount(encoded, "ext4"),
  mount("/var/lib", "nfs4"),
  mount("/var/lib/recovery\\040ledger-copy", "nfs4"),
  `123 10 0:86 / ${encoded} rw,relatime`,
])(
  "rejects a local bind, different path, or malformed mount record",
  async (mountInfo) => {
    fs.readFile.mockResolvedValueOnce(mountInfo);
    await expect(verifyRecoveryNfsMount(directory)).rejects.toThrow(
      "The independent NFS recovery mount is unavailable.",
    );
    expect(fs.statfs).not.toHaveBeenCalled();
  },
);

it("rejects a fallback filesystem even if the recorded mount was NFS", async () => {
  fs.readFile.mockResolvedValueOnce(mount(encoded, "nfs4"));
  fs.statfs.mockResolvedValueOnce({ type: 0xef53 });
  await expect(verifyRecoveryNfsMount(directory)).rejects.toThrow(
    "The independent NFS recovery mount is unavailable.",
  );
});

it("rejects the root filesystem even if it is NFS", async () => {
  fs.realpath.mockResolvedValueOnce("/");
  fs.readFile.mockResolvedValueOnce(mount("/", "nfs4"));
  await expect(verifyRecoveryNfsMount("/")).rejects.toThrow(
    "The independent NFS recovery mount is unavailable.",
  );
  expect(fs.statfs).not.toHaveBeenCalled();
});

it("pins the NFS destination across the operation and releases it afterward", async () => {
  const close = vi.fn<() => Promise<void>>().mockResolvedValue();
  fs.open.mockResolvedValueOnce({ fd: 42, close });
  fs.readFile.mockResolvedValueOnce(mount(encoded, "nfs"));
  const write = vi
    .fn<(path: string) => Promise<string>>()
    .mockResolvedValue("verified");
  await expect(withRecoveryNfsMount(directory, write)).resolves.toBe(
    "verified",
  );
  expect(write).toHaveBeenCalledExactlyOnceWith("/proc/self/fd/42");
  expect(close).toHaveBeenCalledOnce();
});

it("does not write if the pinned descriptor points to the fallback filesystem", async () => {
  const close = vi.fn<() => Promise<void>>().mockResolvedValue();
  fs.open.mockResolvedValueOnce({ fd: 42, close });
  fs.readFile.mockResolvedValueOnce(mount(encoded, "nfs4"));
  fs.statfs
    .mockResolvedValueOnce({ type: 0x6969 })
    .mockResolvedValueOnce({ type: 0xef53 });
  const write = vi.fn<(path: string) => Promise<void>>();
  await expect(withRecoveryNfsMount(directory, write)).rejects.toThrow(
    "NFS recovery mount is unavailable",
  );
  expect(write).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});
