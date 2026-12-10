import { randomUUID } from "crypto";
import { DataSource } from "typeorm";
import { lockHostname } from "./custom-domains";
import {
  fixtureProvider,
  ingressTargets,
  purchaseConfig,
  PurchaseProvider,
} from "./purchase-provider";

type Claim = { id: string; token: string };
export async function claimPurchase(
  db: DataSource,
  leaseSeconds = 30,
): Promise<Claim | undefined> {
  if (
    !Number.isInteger(leaseSeconds) ||
    leaseSeconds < 1 ||
    leaseSeconds > 3600
  )
    throw new Error("Invalid lease");
  return db.transaction(async (m) => {
    const [job] = await m.query(
      "SELECT purchase_id FROM purchase_jobs WHERE NOT completed AND next_attempt_at<=clock_timestamp() AND (lease_expires_at IS NULL OR lease_expires_at<=clock_timestamp()) ORDER BY purchase_id FOR UPDATE SKIP LOCKED LIMIT 1",
    );
    if (!job) return undefined;
    const token = randomUUID();
    await m.query(
      "UPDATE purchase_jobs SET lease_token=$2,lease_expires_at=clock_timestamp()+($3 * interval '1 second') WHERE purchase_id=$1",
      [job.purchase_id, token, leaseSeconds],
    );
    return { id: String(job.purchase_id), token };
  });
}
async function current(db: DataSource, claim: Claim) {
  const [row] = await db.query(
    "SELECT p.* FROM domain_purchases p JOIN purchase_jobs j ON j.purchase_id=p.id WHERE p.id=$1 AND j.lease_token=$2 AND j.lease_expires_at>clock_timestamp()",
    [claim.id, claim.token],
  );
  return row;
}
async function release(db: DataSource, claim: Claim, complete = false) {
  await db.query(
    "UPDATE purchase_jobs SET lease_token=NULL,lease_expires_at=NULL,completed=$3,next_attempt_at=clock_timestamp()+interval '30 seconds' WHERE purchase_id=$1 AND lease_token=$2 AND lease_expires_at>clock_timestamp()",
    [claim.id, claim.token, complete],
  );
}
export async function processPurchase(
  db: DataSource,
  claim: Claim,
  provider: PurchaseProvider = fixtureProvider,
): Promise<void> {
  let row = await current(db, claim);
  if (!row) return;
  const config = purchaseConfig();
  if (
    !config ||
    config.account !== row.provider_account ||
    config.mode !== row.provider_mode
  ) {
    await release(db, claim);
    return;
  }
  if (row.state === "Queued") {
    let quote;
    try {
      quote = await provider.quote(config, row.hostname);
    } catch {
      await release(db, claim);
      return;
    }
    if (
      !quote ||
      !quote.available ||
      quote.tier !== "standard" ||
      quote.currency !== row.currency ||
      quote.priceMinor !== row.price_minor
    ) {
      await db.transaction(async (m) => {
        await lockHostname(m, row.hostname);
        const [job] = await m.query(
          "SELECT purchase_id FROM purchase_jobs WHERE purchase_id=$1 AND lease_token=$2 AND lease_expires_at>clock_timestamp() FOR UPDATE",
          [claim.id, claim.token],
        );
        if (!job) return;
        const [changed] = await m.query(
          "UPDATE domain_purchases SET state='Failed' WHERE id=$1 AND state='Queued' AND dispatched_at IS NULL RETURNING id",
          [claim.id],
        );
        if (!changed) return;
        await m.query(
          "DELETE FROM purchase_reservations WHERE purchase_id=$1",
          [claim.id],
        );
        await m.query(
          "INSERT INTO purchase_history(purchase_id,state,source) VALUES ($1,'Failed','worker')",
          [claim.id],
        );
        await m.query(
          "UPDATE purchase_jobs SET completed=true,lease_token=NULL,lease_expires_at=NULL WHERE purchase_id=$1",
          [claim.id],
        );
      });
      return;
    }
    const marked = await db.transaction(async (m) => {
      const [account] = await m.query(
        "SELECT id FROM accounts WHERE id=$1 AND status='Active' AND verified_at IS NOT NULL AND custom_domain_entitled=true FOR UPDATE",
        [row.account_id],
      );
      const [site] = await m.query(
        "SELECT id FROM sites WHERE id=$1 AND account_id=$2 FOR UPDATE",
        [row.site_id, row.account_id],
      );
      if (!account || !site) return false;
      await lockHostname(m, row.hostname);
      const [job] = await m.query(
        "SELECT purchase_id FROM purchase_jobs WHERE purchase_id=$1 AND lease_token=$2 AND lease_expires_at>clock_timestamp() FOR UPDATE",
        [claim.id, claim.token],
      );
      const [purchase] = await m.query(
        "SELECT * FROM domain_purchases WHERE id=$1 FOR UPDATE",
        [claim.id],
      );
      const [reservation] = await m.query(
        "SELECT purchase_id FROM purchase_reservations WHERE hostname=$1",
        [row.hostname],
      );
      const [domain] = await m.query(
        "SELECT id FROM domains WHERE hostname=$1",
        [row.hostname],
      );
      if (
        !job ||
        !purchase ||
        purchase.state !== "Queued" ||
        purchase.term_years !== 1 ||
        purchase.auto_renew !== false ||
        purchase.dispatched_at ||
        !reservation ||
        String(reservation.purchase_id) !== claim.id ||
        domain
      )
        return false;
      await m.query(
        "UPDATE domain_purchases SET state='Reconciling',dispatched_at=clock_timestamp() WHERE id=$1",
        [claim.id],
      );
      await m.query(
        "INSERT INTO purchase_history(purchase_id,state,source) VALUES ($1,'Reconciling','worker')",
        [claim.id],
      );
      return true;
    });
    if (!marked) {
      await release(db, claim);
      return;
    }
    try {
      await provider.register(config, row.hostname, row.registrant);
    } catch {
      /* unknown; only read-only reconciliation follows */
    }
    row = await current(db, claim);
    if (!row) return;
  }
  if (row.state === "Reconciling") {
    let outcome;
    try {
      outcome = await provider.reconcile(config, row.hostname);
    } catch {
      await release(db, claim);
      return;
    }
    if (
      outcome.state !== "succeeded" ||
      outcome.account !== row.provider_account ||
      outcome.domain !== row.hostname ||
      !outcome.workflowId ||
      !outcome.registrationId ||
      !outcome.startedAt ||
      !outcome.registeredAt ||
      !Number.isFinite(Date.parse(outcome.startedAt)) ||
      !Number.isFinite(Date.parse(outcome.registeredAt)) ||
      Date.parse(outcome.startedAt) < new Date(row.dispatched_at).getTime() ||
      Date.parse(outcome.registeredAt) < new Date(row.dispatched_at).getTime()
    ) {
      await release(db, claim);
      return;
    }
    const recorded = await db.transaction(async (m) => {
      const [job] = await m.query(
        "SELECT purchase_id FROM purchase_jobs WHERE purchase_id=$1 AND lease_token=$2 AND lease_expires_at>clock_timestamp() FOR UPDATE",
        [claim.id, claim.token],
      );
      if (!job) return false;
      const [p] = await m.query(
        "SELECT state FROM domain_purchases WHERE id=$1 FOR UPDATE",
        [claim.id],
      );
      if (p?.state !== "Reconciling") return false;
      await m.query(
        "UPDATE domain_purchases SET state='Registered',provider_workflow=$2 WHERE id=$1",
        [claim.id, outcome.workflowId],
      );
      await m.query(
        "INSERT INTO purchase_history(purchase_id,state,source) VALUES ($1,'Registered','worker')",
        [claim.id],
      );
      return true;
    });
    if (!recorded) return;
    row = await current(db, claim);
    if (!row) return;
  }
  if (row.state === "Registered" && !row.domain_id) {
    const attached = await db.transaction(async (m) => {
      const [site] = await m.query(
        "SELECT id FROM sites WHERE id=$1 AND account_id=$2 FOR UPDATE",
        [row.site_id, row.account_id],
      );
      if (!site) return false;
      await lockHostname(m, row.hostname);
      const [job] = await m.query(
        "SELECT purchase_id FROM purchase_jobs WHERE purchase_id=$1 AND lease_token=$2 AND lease_expires_at>clock_timestamp() FOR UPDATE",
        [claim.id, claim.token],
      );
      const [p] = await m.query(
        "SELECT * FROM domain_purchases WHERE id=$1 FOR UPDATE",
        [claim.id],
      );
      if (!job || p?.state !== "Registered") return false;
      if (p.domain_id) return true;
      const [other] = await m.query(
        "SELECT id FROM domains WHERE hostname=$1",
        [p.hostname],
      );
      if (other) {
        await m.query(
          "UPDATE domain_purchases SET state='Conflict' WHERE id=$1",
          [claim.id],
        );
        await m.query(
          "INSERT INTO purchase_history(purchase_id,state,source) VALUES ($1,'Conflict','worker')",
          [claim.id],
        );
        return false;
      }
      const [domain] = await m.query(
        "INSERT INTO domains(account_id,site_id,hostname,source,state,verified_at,purchase_id) VALUES ($1,$2,$3,'custom_domain','Pending',clock_timestamp(),$4) RETURNING id",
        [p.account_id, p.site_id, p.hostname, p.id],
      );
      await m.query(
        "INSERT INTO domain_history(domain_id,previous_state,new_state,actor,source) VALUES ($1,NULL,'Pending','worker','worker')",
        [domain.id],
      );
      await m.query("UPDATE domain_purchases SET domain_id=$2 WHERE id=$1", [
        claim.id,
        domain.id,
      ]);
      return true;
    });
    if (!attached) {
      await release(db, claim);
      return;
    }
    row = await current(db, claim);
    if (!row) return;
  }
  if (
    row.state === "Registered" &&
    row.domain_id &&
    row.routing_state !== "Ready"
  ) {
    const targets = ingressTargets();
    if (!targets) {
      await release(db, claim);
      return;
    }
    const guard = db.createQueryRunner();
    await guard.connect();
    let held = false;
    let routing: "ready" | "pending" | "conflict";
    try {
      const [lock] = await guard.query(
        "SELECT pg_try_advisory_lock(hashtextextended($1,15015)) AS held",
        [row.hostname],
      );
      held = lock.held;
      if (!held || !(await current(db, claim))) {
        await release(db, claim);
        return;
      }
      routing = await provider.routing(config, row.hostname, targets);
      const next =
        routing === "ready"
          ? "Ready"
          : routing === "conflict"
            ? "Conflict"
            : "Pending";
      await db.transaction(async (m) => {
        const [job] = await m.query(
          "SELECT purchase_id FROM purchase_jobs WHERE purchase_id=$1 AND lease_token=$2 AND lease_expires_at>clock_timestamp() FOR UPDATE",
          [claim.id, claim.token],
        );
        if (!job) return;
        const [changed] = await m.query(
          "UPDATE domain_purchases SET routing_state=$2 WHERE id=$1 AND state='Registered' AND routing_state<>$2 RETURNING id",
          [claim.id, next],
        );
        if (changed)
          await m.query(
            "INSERT INTO purchase_history(purchase_id,state,source) VALUES ($1,$2,'worker')",
            [claim.id, `Routing${next}`],
          );
      });
    } catch {
      await release(db, claim);
      return;
    } finally {
      if (held)
        await guard.query(
          "SELECT pg_advisory_unlock(hashtextextended($1,15015))",
          [row.hostname],
        );
      await guard.release();
    }
    await release(db, claim, routing === "ready" || routing === "conflict");
    return;
  }
  await release(
    db,
    claim,
    row.state === "Conflict" || row.routing_state === "Ready",
  );
}
