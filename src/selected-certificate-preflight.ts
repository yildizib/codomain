import { X509Certificate, createPrivateKey, createPublicKey } from "crypto";
import { constants } from "fs";
import { lstat, open, readdir } from "fs/promises";
import path from "path";
const pilotPreviewLabel = /^pv-[a-f0-9]{32}$/;

/** Inspect the same private selected bundles loaded by Caddy, without logging material. */
export async function checkSelectedCertificates(
  root: string | undefined,
  base: string,
): Promise<void> {
  try {
    await inspectSelectedCertificates(root, base);
  } catch {
    throw new Error(
      "Selected certificates are unsafe or conflict with static platform",
    );
  }
}
async function inspectSelectedCertificates(
  root: string | undefined,
  base: string,
): Promise<void> {
  if (!root || !path.isAbsolute(root))
    throw new Error("Unsafe selected certificates");
  const selected = path.join(root, "selected");
  for (const directory of [root, selected]) {
    const stat = await lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink() || stat.mode & 0o077)
      throw new Error("Unsafe selected certificates");
  }
  for (const entry of await readdir(selected)) {
    const file = await open(
      path.join(selected, entry),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > 256 * 1024 || stat.mode & 0o077)
        throw new Error("Unsafe selected certificates");
      const content = await file.readFile("utf8");
      const blocks = [
        ...content.matchAll(
          /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
        ),
      ];
      const key = content.match(
        /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC )?PRIVATE KEY-----/,
      );
      if (
        !blocks.length ||
        !key ||
        (content.match(/-----BEGIN CERTIFICATE-----/g) || []).length !==
          blocks.length
      )
        throw new Error("Unsafe selected certificates");
      const certificates = blocks.map((block) => new X509Certificate(block[0]));
      const certificate = certificates[0];
      if (
        !createPublicKey(createPrivateKey(key[0]))
          .export({ type: "spki", format: "der" })
          .equals(certificate.publicKey.export({ type: "spki", format: "der" }))
      )
        throw new Error("Unsafe selected certificates");
      const names = certificate.subjectAltName?.split(", ");
      if (
        !names?.length ||
        names.some((name) => !/^DNS:(?:\*\.)?[a-z0-9.-]+$/i.test(name))
      )
        throw new Error("Unsafe selected certificates");
      const sample = `pv-${"0".repeat(32)}.${base}`;
      if (
        certificate.checkHost(base, { subject: "never" }) ||
        certificate.checkHost(sample, { subject: "never" }) ||
        names.some((name) => {
          const host = name.slice(4).toLowerCase();
          return (
            host.endsWith(`.${base}`) &&
            pilotPreviewLabel.test(host.slice(0, -base.length - 1))
          );
        })
      )
        throw new Error("Selected certificate collides with static platform");
    } finally {
      await file.close();
    }
  }
}
