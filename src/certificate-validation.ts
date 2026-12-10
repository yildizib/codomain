import { createPrivateKey, createPublicKey, X509Certificate } from "crypto";
import { execFile } from "child_process";
import { mkdtemp, rm, writeFile } from "fs/promises";
import os from "os";
import path from "path";
import { promisify } from "util";

const exec = promisify(execFile);
const maxInput = 128 * 1024;

export class CertificateValidationError extends Error {
  constructor() {
    super("Invalid or untrusted certificate material");
  }
}

function certificates(input: string): string[] {
  if (typeof input !== "string" || Buffer.byteLength(input) > maxInput)
    throw new CertificateValidationError();
  const blocks =
    input.match(
      /-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----/g,
    ) || [];
  if (
    !blocks.length ||
    input
      .replace(
        /-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----/g,
        "",
      )
      .trim()
  )
    throw new CertificateValidationError();
  return blocks;
}

/** Validate a leaf, its intermediates and the private key without trusting supplied roots. */
export async function validateCertificate(
  input: { hostname: string; certificate: string; privateKey: string },
  trustedCaFile?: string,
): Promise<{ fingerprint: string; notBefore: Date; notAfter: Date }> {
  let directory: string | undefined;
  try {
    if (
      typeof input.hostname !== "string" ||
      input.hostname.length > 253 ||
      input.hostname.split(".").length < 2 ||
      !input.hostname
        .split(".")
        .every((label) =>
          /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label),
        ) ||
      typeof input.privateKey !== "string" ||
      Buffer.byteLength(input.privateKey) > maxInput ||
      !/^-----BEGIN (?:PRIVATE KEY|RSA PRIVATE KEY|EC PRIVATE KEY)-----\r?\n[A-Za-z0-9+/=\r\n]+-----END (?:PRIVATE KEY|RSA PRIVATE KEY|EC PRIVATE KEY)-----\s*$/.test(
        input.privateKey,
      )
    )
      throw new CertificateValidationError();
    const chain = certificates(input.certificate);
    if (chain.length > 10) throw new CertificateValidationError();
    const leaf = new X509Certificate(chain[0]);
    const notBefore = new Date(leaf.validFrom);
    const notAfter = new Date(leaf.validTo);
    const now = Date.now();
    if (
      leaf.subjectAltName !== `DNS:${input.hostname}` ||
      !leaf.checkHost(input.hostname, { subject: "never", wildcards: false }) ||
      !Number.isFinite(notBefore.getTime()) ||
      !Number.isFinite(notAfter.getTime()) ||
      now < notBefore.getTime() ||
      now >= notAfter.getTime() ||
      !createPublicKey(createPrivateKey(input.privateKey))
        .export({ type: "spki", format: "der" })
        .equals(leaf.publicKey.export({ type: "spki", format: "der" }))
    )
      throw new CertificateValidationError();
    // Only public certificates are written to the temporary verification directory.
    directory = await mkdtemp(path.join(os.tmpdir(), "codomain-cert-"));
    const leafPath = path.join(directory, "leaf.pem");
    const chainPath = path.join(directory, "chain.pem");
    await writeFile(leafPath, chain[0], { mode: 0o600 });
    await writeFile(chainPath, chain.slice(1).join("\n"), { mode: 0o600 });
    const args = [
      "verify",
      "-purpose",
      "sslserver",
      "-verify_hostname",
      input.hostname,
    ];
    if (trustedCaFile)
      args.push("-CAfile", trustedCaFile, "-no-CApath", "-no-CAstore");
    if (chain.length > 1) args.push("-untrusted", chainPath);
    args.push(leafPath);
    await exec("openssl", args, { timeout: 10000, maxBuffer: 16384 });
    return {
      fingerprint: leaf.fingerprint256.replace(/:/g, "").toLowerCase(),
      notBefore,
      notAfter,
    };
  } catch {
    throw new CertificateValidationError();
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}
