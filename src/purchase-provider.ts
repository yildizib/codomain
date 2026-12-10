import { isIP } from "net";

// This adapter is deliberately restricted to a task-local fixture. It cannot be
// pointed at a public Cloudflare endpoint or a caller-supplied destination.
export type PurchaseConfig = {
  account: string;
  mode: "synthetic";
  endpoint: string;
};
export type Quote = {
  available: boolean;
  tier: "standard" | "premium";
  currency: string;
  priceMinor: number;
};
export type Registrant = {
  name: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
};
export type ProviderResult = {
  account: string;
  domain: string;
  state: "succeeded" | "pending" | "unknown" | "failed";
  workflowId?: string;
  registrationId?: string;
  startedAt?: string;
  registeredAt?: string;
};
export interface PurchaseProvider {
  quote(config: PurchaseConfig, domain: string): Promise<Quote>;
  register(
    config: PurchaseConfig,
    domain: string,
    registrant: Registrant,
  ): Promise<ProviderResult>;
  reconcile(config: PurchaseConfig, domain: string): Promise<ProviderResult>;
  routing(
    config: PurchaseConfig,
    domain: string,
    targets: string[],
  ): Promise<"ready" | "pending" | "conflict">;
}
export function purchaseConfig(): PurchaseConfig | undefined {
  if (process.env.PURCHASE_LOCAL_ENABLED !== "true") return undefined;
  const account = process.env.PURCHASE_PROVIDER_ACCOUNT;
  const raw = process.env.PURCHASE_FIXTURE_URL;
  if (!account || !/^[a-zA-Z0-9_-]{1,64}$/.test(account) || !raw)
    return undefined;
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "http:" ||
      url.hostname !== "127.0.0.1" ||
      !url.port ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    )
      return undefined;
    return { account, mode: "synthetic", endpoint: url.origin };
  } catch {
    return undefined;
  }
}
async function request(
  config: PurchaseConfig,
  path: string,
  method: "GET" | "POST",
  body?: unknown,
): Promise<any> {
  const response = await fetch(`${config.endpoint}/client/v4${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(2000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Provider unavailable");
  if (!response.body) throw new Error("Provider unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.length;
      if (total > 65536) throw new Error("Provider response too large");
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function result(body: any) {
  if (!body || body.success !== true || !body.result)
    throw new Error("Provider unavailable");
  return body.result;
}
function minor(cost: unknown): number {
  if (
    typeof cost !== "string" ||
    !/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,2})?$/.test(cost)
  )
    throw new Error("Invalid price");
  const [whole, fraction = ""] = cost.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amount) || amount > 2147483647)
    throw new Error("Invalid price");
  return amount;
}
function workflow(
  config: PurchaseConfig,
  domain: string,
  data: any,
): ProviderResult {
  const r = result(data);
  const root = `/accounts/${encodeURIComponent(config.account)}/registrar/registrations/${encodeURIComponent(domain)}`;
  if (
    r.context?.domain_name !== domain ||
    r.links?.self !== `${root}/registration-status` ||
    r.links?.resource !== root ||
    typeof r.created_at !== "string" ||
    Number.isNaN(Date.parse(r.created_at))
  )
    throw new Error("Uncorrelated workflow");
  return {
    account: config.account,
    domain,
    state:
      r.state === "succeeded" && r.completed === true ? "succeeded" : "unknown",
    workflowId: r.links.self,
    startedAt: r.created_at,
  };
}
export const fixtureProvider: PurchaseProvider = {
  async quote(config, domain) {
    const r = result(
      await request(
        config,
        `/accounts/${encodeURIComponent(config.account)}/registrar/domain-check`,
        "POST",
        { domains: [domain] },
      ),
    );
    if (
      !Array.isArray(r.domains) ||
      r.domains.length !== 1 ||
      r.domains[0].name !== domain
    )
      throw new Error("Invalid quote");
    const d = r.domains[0];
    return {
      available: d.registrable === true,
      tier: d.tier,
      currency: d.pricing?.currency,
      priceMinor: minor(d.pricing?.registration_cost),
    };
  },
  async register(config, domain, contact) {
    const registrant = {
      email: contact.email,
      phone: contact.phone,
      postal_info: {
        name: contact.name,
        address: {
          street: contact.street,
          city: contact.city,
          state: contact.state,
          postal_code: contact.postalCode,
          country_code: contact.countryCode,
        },
      },
    };
    const data = await request(
      config,
      `/accounts/${encodeURIComponent(config.account)}/registrar/registrations`,
      "POST",
      {
        domain_name: domain,
        years: 1,
        auto_renew: false,
        contacts: { registrant },
      },
    );
    return workflow(config, domain, data);
  },
  async reconcile(config, domain) {
    const root = `/accounts/${encodeURIComponent(config.account)}/registrar/registrations/${encodeURIComponent(domain)}`;
    const w = workflow(
      config,
      domain,
      await request(config, `${root}/registration-status`, "GET"),
    );
    if (w.state !== "succeeded") return w;
    const registration = result(await request(config, root, "GET"));
    if (
      registration.domain_name !== domain ||
      !registration.created_at ||
      !registration.expires_at ||
      registration.auto_renew !== false ||
      registration.status !== "active" ||
      !Number.isFinite(Date.parse(registration.created_at)) ||
      !Number.isFinite(Date.parse(registration.expires_at)) ||
      Date.parse(registration.expires_at) <= Date.parse(registration.created_at)
    )
      throw new Error("Uncorrelated registration");
    return {
      ...w,
      registrationId: domain,
      registeredAt: registration.created_at,
    };
  },
  async routing(config, domain, targets) {
    const zones = await request(
      config,
      `/zones?account.id=${encodeURIComponent(config.account)}&name=${encodeURIComponent(domain)}&per_page=50`,
      "GET",
    );
    if (
      zones.success === true &&
      Array.isArray(zones.result) &&
      zones.result.length === 0 &&
      (zones.result_info?.total_pages === 0 ||
        zones.result_info?.total_pages === 1)
    )
      return "pending";
    if (
      zones.success !== true ||
      !Array.isArray(zones.result) ||
      zones.result.length !== 1 ||
      zones.result_info?.total_pages !== 1 ||
      zones.result[0].name !== domain ||
      zones.result[0].account?.id !== config.account ||
      !/^[a-zA-Z0-9_-]+$/.test(zones.result[0].id)
    )
      return "conflict";
    const prefix = `/zones/${encodeURIComponent(zones.result[0].id)}/dns_records`;
    const list = async () => {
      const data = await request(
        config,
        `${prefix}?name=${encodeURIComponent(domain)}&per_page=100`,
        "GET",
      );
      if (
        data.success !== true ||
        !Array.isArray(data.result) ||
        data.result_info?.total_pages !== 1
      )
        throw new Error("Incomplete records");
      return data.result;
    };
    const examine = (rows: any[]) =>
      rows.filter(
        (r: any) =>
          r.name === domain &&
          (r.type === "A" || r.type === "AAAA" || r.type === "CNAME"),
      );
    const before = examine(await list());
    if (
      before.some(
        (r: any) =>
          r.type === "CNAME" ||
          r.proxied !== false ||
          !targets.includes(r.content) ||
          (isIP(r.content) === 4 ? r.type !== "A" : r.type !== "AAAA"),
      ) ||
      new Set(before.map((r: any) => r.content)).size !== before.length
    )
      return "conflict";
    for (const target of targets.filter(
      (t) => !before.some((r: any) => r.content === t),
    ))
      await request(config, prefix, "POST", {
        type: isIP(target) === 4 ? "A" : "AAAA",
        name: domain,
        content: target,
        proxied: false,
      });
    const after = examine(await list());
    return after.length === targets.length &&
      after.every(
        (r: any) =>
          r.proxied === false &&
          targets.includes(r.content) &&
          (isIP(r.content) === 4 ? r.type === "A" : r.type === "AAAA"),
      ) &&
      new Set(after.map((r: any) => r.content)).size === after.length
      ? "ready"
      : "conflict";
  },
};
export function ingressTargets(): string[] | undefined {
  const items = (process.env.CUSTOM_DOMAIN_INGRESS_IPS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (
    !items.length ||
    items.some((x) => !isIP(x)) ||
    new Set(items).size !== items.length
  )
    return undefined;
  return items.sort();
}
