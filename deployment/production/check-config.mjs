import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, sep } from "node:path";
import { isIP } from "node:net";
import { stdin } from "node:process";

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function isHttpsOrigin(value) {
  if (typeof value !== "string") return false;
  const origin = URL.parse(value);
  return origin?.protocol === "https:" && origin.origin === value;
}

try {
  const chunks = await Array.fromAsync(stdin);
  const { services, secrets } = JSON.parse(Buffer.concat(chunks).toString());
  const release = /^codomain-worker:([a-f0-9]{40})$/.exec(
    services.worker?.image,
  )?.[1];
  requireValue(release, "Set the release to one full commit.");
  for (const [service, name] of [
    ["web", "web"],
    ["api", "api"],
    ["mcp", "mcp"],
    ["worker", "worker"],
    ["migrate", "worker"],
    ["clamav", "scanner"],
    ["clamav-signatures", "scanner"],
  ]) {
    requireValue(
      services[service]?.image === `codomain-${name}:${release}` &&
        services[service].pull_policy === "never",
      `Run ${service} from the image built here for the release commit.`,
    );
  }
  const digest = /@sha256:[a-f0-9]{64}$/;
  requireValue(
    digest.test(services.smtp?.image),
    "Pin the configured Postfix image by digest.",
  );
  const caddyfile = services.caddy?.volumes?.find(
    ({ target }) => target === "/etc/caddy/Caddyfile",
  )?.source;
  requireValue(
    typeof caddyfile === "string" &&
      isAbsolute(caddyfile) &&
      (await stat(caddyfile).catch(() => null))?.isFile(),
    "Provide the reviewed production Caddyfile.",
  );

  const api = services.api.environment;
  requireValue(
    isHttpsOrigin(api.CODOMAIN_PANEL_ORIGIN),
    "Set an exact HTTPS panel origin.",
  );
  requireValue(
    isHttpsOrigin(api.CODOMAIN_MCP_ORIGIN),
    "Set an exact HTTPS MCP origin.",
  );
  requireValue(
    typeof api.CODOMAIN_SITE_SUFFIX === "string" &&
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(
        api.CODOMAIN_SITE_SUFFIX,
      ) &&
      api.CODOMAIN_SITE_SUFFIX.length <= 253,
    "Set a valid lowercase DNS suffix.",
  );
  requireValue(
    typeof api.CODOMAIN_TRUSTED_PROXY_IP === "string" &&
      isIP(api.CODOMAIN_TRUSTED_PROXY_IP),
    "Set the exact ingress proxy IP.",
  );
  const destinations = [];
  for (const target of [
    "/var/lib/codomain-recovery",
    "/var/lib/codomain-recovery-witness",
  ]) {
    const directory = services.worker.volumes.find(
      (volume) => volume.target === target,
    )?.source;
    requireValue(
      typeof directory === "string" &&
        isAbsolute(directory) &&
        (await stat(directory).catch(() => null))?.isDirectory(),
      "Provide existing directories for the independent recovery ledger and witness.",
    );
    destinations.push(await realpath(directory).catch(() => ""));
  }
  const [ledger, witness] = destinations;
  requireValue(
    ledger &&
      witness &&
      ledger !== witness &&
      !ledger.startsWith(`${witness}${sep}`) &&
      !witness.startsWith(`${ledger}${sep}`),
    "The recovery witness must be separate from the recovery ledger.",
  );
  const required = ["database_password", "identity_key"];
  if (api.CODOMAIN_GOOGLE_CLIENT_ID) required.push("google_client_secret");
  for (const name of required) {
    const file = secrets[name]?.file;
    const details =
      typeof file === "string" && isAbsolute(file)
        ? await stat(file).catch(() => null)
        : null;
    requireValue(
      details?.isFile() && details.size > 0 && details.size <= 4096,
      `Provide a regular file for ${name}.`,
    );
    const value = await readFile(file, "utf8").catch(() => "");
    requireValue(
      name === "identity_key"
        ? /^[0-9a-fA-F]{64}\n?$/.test(value)
        : /^[^\s\0]{24,}\n?$/.test(value),
      `Invalid ${name} secret file.`,
    );
  }
  console.log(
    "Release image references, public origins, proxy, ledger directory and secret files validated.",
  );
} catch (error) {
  // File paths and parsed Compose data can contain sensitive settings.
  if (error instanceof SyntaxError || error instanceof TypeError) {
    console.error("Invalid production Compose configuration.");
  } else if (error instanceof Error) {
    console.error(error.message);
  }
  process.exitCode = 1;
}
