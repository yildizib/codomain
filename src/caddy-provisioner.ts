import { createHash } from "crypto";
import { readFile } from "fs/promises";
import { request } from "http";
import { connect } from "tls";
import { staticPilot } from "./static-profile";
import { checkSelectedCertificates } from "./selected-certificate-preflight";

function adminRequest(
  socketPath: string,
  method: string,
  path: string,
  body?: Buffer,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath,
        method,
        path,
        headers: body
          ? {
              "Content-Type": "application/json",
              "Cache-Control": "must-revalidate",
              "Content-Length": body.length,
            }
          : undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 1024 * 1024) req.destroy();
          else chunks.push(chunk);
        });
        res.on("end", () =>
          res.statusCode === 200
            ? resolve(Buffer.concat(chunks))
            : reject(new Error("Caddy reload failed")),
        );
        res.on("error", reject);
      },
    );
    req.setTimeout(10000, () => req.destroy());
    req.on("error", reject);
    req.end(body);
  });
}

/** The socket, ingress address and optional test CA come only from trusted configuration. */
export class CaddyProvisioner {
  constructor(
    private socketPath: string,
    private ingressAddress: string,
    private testCaFile?: string,
    private ingressPort = 443,
  ) {}

  async reload(): Promise<void> {
    try {
      if (staticPilot())
        await checkSelectedCertificates(
          process.env.HTTPS_ROOT,
          process.env.PLATFORM_BASE_DOMAIN || "",
        );
      const config = await adminRequest(this.socketPath, "GET", "/config/");
      await adminRequest(this.socketPath, "POST", "/load", config);
    } catch {
      throw new Error("Caddy reload failed");
    }
  }

  async verify(hostname: string, fingerprint: string): Promise<void> {
    const ca = this.testCaFile ? await readFile(this.testCaFile) : undefined;
    await new Promise<void>((resolve, reject) => {
      const socket = connect(
        {
          host: this.ingressAddress,
          port: this.ingressPort,
          servername: hostname,
          ca,
        },
        () => {
          const certificate = socket.getPeerCertificate();
          const actual =
            certificate.raw &&
            createHash("sha256").update(certificate.raw).digest("hex");
          socket.end();
          if (actual === fingerprint) resolve();
          else reject(new Error("Caddy certificate mismatch"));
        },
      );
      socket.setTimeout(10000, () =>
        socket.destroy(new Error("TLS handshake timed out")),
      );
      socket.on("error", () =>
        reject(new Error("Caddy TLS verification failed")),
      );
    });
  }
}
