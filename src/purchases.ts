import { getDomain } from "tldts";
import { DataSource } from "typeorm";
import { AllocationAuth, SubdomainError } from "./subdomains";
import {
  entitled,
  lockHostname,
  normalizeCustomHostname,
} from "./custom-domains";
import {
  fixtureProvider,
  purchaseConfig,
  PurchaseProvider,
  Registrant,
} from "./purchase-provider";

const id = /^[1-9][0-9]{0,18}$/;
function purchaseHostname(input: string) {
  const host = normalizeCustomHostname(input);
  if (!/\.(com|net)$/.test(host) || getDomain(host) !== host)
    throw new SubdomainError("invalid");
  const protectedNames = [
    process.env.PLATFORM_BASE_DOMAIN,
    process.env.SERVICE_HOST,
    process.env.PREVIEW_BASE_DOMAIN,
  ];
  if (
    protectedNames.some((value) =>
      value?.toLowerCase().replace(/\.$/, "").endsWith(`.${host}`),
    )
  )
    throw new SubdomainError("reserved");
  return host;
}
function configOrFail() {
  const config = purchaseConfig();
  if (!config) throw new SubdomainError("unavailable");
  return config;
}
function safe(row: any) {
  return {
    id: String(row.id),
    siteId: String(row.site_id),
    hostname: row.hostname,
    state: row.state,
    routingState: row.routing_state,
    domainId: row.domain_id ? String(row.domain_id) : null,
    priceMinor: row.price_minor,
    currency: row.currency,
    termYears: row.term_years,
    autoRenew: row.auto_renew,
    confirmedAt: row.confirmed_at,
  };
}
function checkRegistrant(value: Registrant): Registrant {
  if (!value || typeof value !== "object") throw new SubdomainError("invalid");
  const fields = [
    "name",
    "email",
    "phone",
    "street",
    "city",
    "state",
    "postalCode",
    "countryCode",
  ] as const;
  const result = {} as Registrant;
  for (const field of fields) {
    const v = value[field];
    if (
      typeof v !== "string" ||
      !v.trim() ||
      v.length > 200 ||
      /[\x00-\x1f\x7f]/.test(v)
    )
      throw new SubdomainError("invalid");
    result[field] = v.trim();
  }
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email) ||
    !/^\+[0-9.]{6,20}$/.test(result.phone) ||
    !/^[A-Z]{2}$/.test(result.countryCode)
  )
    throw new SubdomainError("invalid");
  return result;
}
export async function quotePurchase(
  db: DataSource,
  auth: AllocationAuth,
  siteId: string,
  hostname: string,
  provider: PurchaseProvider = fixtureProvider,
) {
  const config = configOrFail();
  const host = purchaseHostname(hostname);
  if (!id.test(siteId)) throw new SubdomainError("invalid");
  await db.transaction(async (m) => {
    const account = await entitled(m, auth);
    const [site] = await m.query(
      "SELECT id FROM sites WHERE id::text=$1 AND account_id=$2",
      [siteId, account],
    );
    if (!site) throw new SubdomainError("site_not_found");
  });
  let quote;
  try {
    quote = await provider.quote(config, host);
  } catch {
    throw new SubdomainError("unavailable");
  }
  if (
    !quote ||
    quote.available !== true ||
    quote.tier !== "standard" ||
    !Number.isSafeInteger(quote.priceMinor) ||
    quote.priceMinor < 0 ||
    quote.priceMinor > 2147483647 ||
    !/^[A-Z]{3}$/.test(quote.currency)
  )
    throw new SubdomainError("unavailable");
  return db.transaction(async (m) => {
    const account = await entitled(m, auth);
    const [site] = await m.query(
      "SELECT id FROM sites WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
      [siteId, account],
    );
    if (!site) throw new SubdomainError("site_not_found");
    const [row] = await m.query(
      "INSERT INTO purchase_quotes(account_id,site_id,hostname,provider_account,provider_mode,price_minor,currency,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+interval '5 minutes') RETURNING id::text,hostname,price_minor,currency,expires_at",
      [
        account,
        siteId,
        host,
        config.account,
        config.mode,
        quote.priceMinor,
        quote.currency,
      ],
    );
    return {
      id: row.id,
      hostname: row.hostname,
      priceMinor: row.price_minor,
      currency: row.currency,
      termYears: 1,
      autoRenew: false,
      expiresAt: row.expires_at,
    };
  });
}
export async function confirmPurchase(
  db: DataSource,
  auth: AllocationAuth,
  input: {
    quoteId: string;
    requestKey: string;
    registrant: Registrant;
    confirmed: boolean;
  },
) {
  const config = configOrFail();
  if (
    !id.test(input.quoteId) ||
    typeof input.requestKey !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(input.requestKey) ||
    input.confirmed !== true
  )
    throw new SubdomainError("invalid");
  const registrant = checkRegistrant(input.registrant);
  return db
    .transaction(async (m) => {
      const account = await entitled(m, auth);
      const [existing] = await m.query(
        "SELECT * FROM domain_purchases WHERE account_id=$1 AND request_key=$2",
        [account, input.requestKey],
      );
      if (existing) {
        if (
          String(existing.quote_id) !== input.quoteId ||
          JSON.stringify(existing.registrant) !== JSON.stringify(registrant)
        ) {
          // PostgreSQL JSONB does not preserve insertion order.
          if (
            String(existing.quote_id) !== input.quoteId ||
            Object.keys(registrant).some(
              (k) =>
                existing.registrant[k] !== registrant[k as keyof Registrant],
            )
          )
            throw new SubdomainError("invalid");
        }
        return safe(existing);
      }
      const [quote] = await m.query(
        "SELECT * FROM purchase_quotes WHERE id::text=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
        [input.quoteId, account],
      );
      if (
        !quote ||
        quote.provider_account !== config.account ||
        quote.provider_mode !== config.mode
      )
        throw new SubdomainError("unavailable");
      const [site] = await m.query(
        "SELECT id FROM sites WHERE id=$1 AND account_id=$2 FOR UPDATE",
        [quote.site_id, account],
      );
      if (!site) throw new SubdomainError("site_not_found");
      await lockHostname(m, quote.hostname);
      const [taken] = await m.query(
        "SELECT EXISTS(SELECT 1 FROM domains WHERE hostname=$1) OR EXISTS(SELECT 1 FROM purchase_reservations WHERE hostname=$1) AS taken",
        [quote.hostname],
      );
      if (taken.taken) throw new SubdomainError("unavailable");
      const [row] = await m.query(
        "INSERT INTO domain_purchases(account_id,site_id,hostname,request_key,quote_id,provider_account,provider_mode,price_minor,currency,registrant,state,source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Queued',$11) RETURNING *",
        [
          account,
          quote.site_id,
          quote.hostname,
          input.requestKey,
          quote.id,
          config.account,
          config.mode,
          quote.price_minor,
          quote.currency,
          JSON.stringify(registrant),
          auth.kind,
        ],
      );
      await m.query(
        "INSERT INTO purchase_reservations(hostname,purchase_id) VALUES ($1,$2)",
        [quote.hostname, row.id],
      );
      await m.query("INSERT INTO purchase_jobs(purchase_id) VALUES ($1)", [
        row.id,
      ]);
      await m.query(
        "INSERT INTO purchase_history(purchase_id,state,source) VALUES ($1,'Queued',$2)",
        [row.id, auth.kind],
      );
      return safe(row);
    })
    .catch((error: unknown) => {
      if (error instanceof SubdomainError) throw error;
      throw new SubdomainError("unavailable");
    });
}
export async function purchaseStatus(
  db: DataSource,
  auth: AllocationAuth,
  purchaseId: string,
) {
  if (!id.test(purchaseId)) throw new SubdomainError("invalid");
  return db.transaction(async (m) => {
    const account = await entitled(m, auth);
    const [row] = await m.query(
      "SELECT * FROM domain_purchases WHERE id::text=$1 AND account_id=$2",
      [purchaseId, account],
    );
    if (!row) throw new SubdomainError("forbidden");
    return safe(row);
  });
}
