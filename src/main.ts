import { quotePurchase, confirmPurchase, purchaseStatus } from "./purchases";
import {
  createCustomDomainRequest,
  verifyCustomDomainRequest,
} from "./custom-domains";
import "reflect-metadata";
import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  Module,
  UseInterceptors,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Request, Response } from "express";
import { randomBytes, scryptSync, createHash } from "crypto";
import { isIP } from "net";
import { mailTransports } from "./mail";
import { database } from "./database";
import { SettingsCache } from "./settings-cache";
import {
  accountUsage,
  changeAllowance,
  changeAccountStatus,
  changeDomainStatus,
} from "./administration";
import { decidePublication, offlinePublication } from "./publication";
import {
  issuePreview,
  revokePreview,
  startPreviewServer,
  listPreviewArtifacts,
} from "./preview";
import {
  allocateSubdomain,
  checkSubdomainAvailability,
  suggestSubdomain,
  SubdomainError,
} from "./subdomains";
import { startTlsPermission } from "./tls-permission";
import { startLiveServer } from "./live";
import { checkStaticPilotCollisions } from "./static-profile";
import { siteStatus } from "./site-status";
import { removeVersion } from "./version-retention";
import { PublicationError } from "./publication";
import { Recovery, passwordMatches } from "./recovery";
import { activityPage, observeActivity } from "./activity";
import {
  installCustomerCertificate,
  reconcileCertificateInstalls,
} from "./certificate-install";
import { CaddyProvisioner } from "./caddy-provisioner";
import { confirmSyntheticCertificateOrder } from "./certificate-orders";
import { DashboardRequests } from "./dashboard-requests";

const db = database();
const dashboardRequests = new DashboardRequests();
const httpsRoot = process.env.HTTPS_ROOT;
const caddySocket = process.env.CADDY_ADMIN_SOCKET;
const caddyIngress = process.env.CADDY_INGRESS_ADDRESS;
const caddy =
  caddySocket && caddyIngress
    ? new CaddyProvisioner(
        caddySocket,
        caddyIngress,
        process.env.CERTIFICATE_TEST_CA,
      )
    : undefined;
const settings = new SettingsCache(db);
const names = ["terms", "rules", "disclaimers"] as const;
const required = (key: string) => {
  const value = process.env[key];
  if (!value?.trim()) throw new Error(`${key} is required`);
  return value;
};
const policies = names.map((name) => ({
  name,
  version: required(`POLICY_${name.toUpperCase()}_VERSION`),
  text: required(`POLICY_${name.toUpperCase()}_TEXT`),
}));
const origin = new URL(required("PUBLIC_ORIGIN"));
if (
  origin.pathname !== "/" ||
  origin.search ||
  origin.hash ||
  !["https:", "http:"].includes(origin.protocol) ||
  (origin.protocol !== "https:" && origin.hostname !== "localhost")
)
  throw new Error("PUBLIC_ORIGIN must be an HTTPS origin");
const proxy = required("TRUSTED_PROXY_IP").replace(/^::ffff:/, "");
if (!isIP(proxy)) throw new Error("TRUSTED_PROXY_IP must be an IP address");
const smtpOptions = {
  host: required("SMTP_HOST"),
  port: Number(required("SMTP_PORT")),
  secure: process.env.SMTP_SECURE === "true",
  auth: process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: required("SMTP_PASSWORD") }
    : undefined,
};
const transports = mailTransports(smtpOptions);
const transport = transports.verification;
const sender = required("SMTP_FROM");
const recovery = new Recovery(db, transports.recovery, sender, origin.origin);
const validMailbox = (s: string) =>
  s.length <= 254 &&
  /^[^\s@,<>"()\[\]\\:;]+@[^\s@,<>"()\[\]\\:;]+\.[^\s@,<>"()\[\]\\:;]+$/.test(
    s,
  );
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("hex");
const esc = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const layout = (title: string, body: string) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(title)}</title><main><h1>${esc(title)}</h1>${body}</main></html>`;
async function subdomainForm(accountId: string, label = "", siteId = "") {
  const sites: { id: string; name: string }[] = await db.query(
    "SELECT id,name FROM sites WHERE account_id=$1 ORDER BY id",
    [accountId],
  );
  const options = sites
    .map(
      (site) =>
        `<option value="${esc(site.id)}"${site.id === siteId ? " selected" : ""}>${esc(site.name)} (site ${esc(site.id)})</option>`,
    )
    .join("");
  return `<p>Default allowance: ${settings.value === null ? "Unavailable" : esc(settings.value)}</p><form method="post" action="/subdomains/check"><label>Name <input name="label" value="${esc(label)}" required></label><label>Site <select name="site_id"><option value="">Create a new site</option>${options}</select></label><button>Check availability</button><button formaction="/subdomains/allocate">Allocate</button><button formaction="/subdomains/suggest" formnovalidate>Generate suggestion</button></form>`;
}
function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
function clientIp(req: Request) {
  const peer = req.socket.remoteAddress?.replace(/^::ffff:/, "");
  if (peer !== proxy) throw new Error("Untrusted proxy");
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded !== "string")
    throw new Error("Missing forwarded address");
  const ip = forwarded
    .split(",")
    .at(-1)
    ?.trim()
    .replace(/^::ffff:/, "");
  if (!ip || !isIP(ip)) throw new Error("Invalid forwarded address");
  return ip;
}
function sameOrigin(req: Request) {
  return req.headers.origin === origin.origin;
}
function cookie(req: Request) {
  return req.headers.cookie
    ?.split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith("__Host-session="))
    ?.slice(15);
}
async function dashboardAccount(req: Request) {
  const raw = cookie(req);
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return undefined;
  const [account] = await db.query(
    "SELECT a.id,a.status,a.role,a.recovery_recipient FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND a.verified_at IS NOT NULL",
    [digest(raw)],
  );
  return account;
}
const observeDashboard = (
  accountId: string,
  action: Parameters<typeof observeActivity>[3],
  outcome: Parameters<typeof observeActivity>[4],
) => observeActivity(db, accountId, "dashboard", action, outcome);
@Controller()
class HealthController {
  @Get("health") async health() {
    await db.query("SELECT 1");
    return { ready: true };
  }
}
@Controller()
@UseInterceptors(dashboardRequests)
class WebController {
  @Get("certificates") async certificates(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const account = await dashboardAccount(req);
    if (!account || account.status !== "Active")
      return res.status(403).send("Forbidden");
    const domains = await db.query(
      "SELECT id::text,hostname FROM domains WHERE account_id=$1 AND source IN ('custom_domain','custom_subdomain') AND state IN ('Pending','Active','Inactive') ORDER BY id",
      [account.id],
    );
    return res.send(
      layout(
        "Custom HTTPS",
        `<form method="post" action="/certificates/customer"><label>Domain <select name="domain_id">${domains.map((d: { id: string; hostname: string }) => `<option value="${esc(d.id)}">${esc(d.hostname)}</option>`).join("")}</select></label><label>Certificate and intermediate chain <textarea name="certificate" required></textarea></label><label>Private key <textarea name="private_key" required></textarea></label><button>Install certificate</button></form>${process.env.CERTIFICATE_PROVIDER_MODE === "synthetic" ? `<h2>Local synthetic SSL.com Basic SSL order</h2><p>Test price: USD 10.00. No real provider request or payment is made.</p><form method="post" action="/certificates/synthetic-order"><label>Domain <select name="domain_id">${domains.map((d: { id: string; hostname: string }) => `<option value="${esc(d.id)}">${esc(d.hostname)}</option>`).join("")}</select></label><input type="hidden" name="request_key" value="${randomBytes(16).toString("hex")}"><input type="hidden" name="product" value="basic_ssl"><input type="hidden" name="price_minor" value="1000"><input type="hidden" name="currency" value="USD"><label><input type="checkbox" name="confirmed" value="yes" required> Confirm this synthetic order for USD 10.00</label><button>Confirm synthetic order</button></form>` : ""}`,
      ),
    );
  }
  @Post("certificates/synthetic-order") async syntheticCertificate(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const raw = cookie(req);
    if (!sameOrigin(req) || !raw || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(403).send("Forbidden");
    if (
      process.env.CERTIFICATE_PROVIDER_MODE !== "synthetic" ||
      !httpsRoot ||
      !caddy ||
      !process.env.CERTIFICATE_TEST_CA ||
      !process.env.CERTIFICATE_TEST_CA_KEY
    )
      return res.status(503).send("Synthetic certificate service unavailable");
    try {
      const order = await confirmSyntheticCertificateOrder(
        db,
        { kind: "dashboard", sessionHash: digest(raw) },
        {
          domainId: req.body.domain_id,
          requestKey: req.body.request_key,
          confirmed: req.body.confirmed === "yes",
          product: req.body.product,
          priceMinor: Number(req.body.price_minor),
          currency: req.body.currency,
        },
        {
          root: httpsRoot,
          caFile: process.env.CERTIFICATE_TEST_CA,
          caKeyFile: process.env.CERTIFICATE_TEST_CA_KEY,
          ingress: caddy,
        },
      );
      return res.send(
        layout(
          "Synthetic certificate order",
          `<p>${esc(order.state)}: ${esc(order.providerReference)}</p><a href="/certificates">Back</a>`,
        ),
      );
    } catch {
      return res
        .status(400)
        .send("Synthetic certificate order could not be completed");
    }
  }
  @Post("certificates/customer") async customerCertificate(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const raw = cookie(req);
    if (!sameOrigin(req) || !raw || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(403).send("Forbidden");
    if (!httpsRoot || !caddy)
      return res.status(503).send("Certificate service unavailable");
    try {
      await installCustomerCertificate(
        db,
        { kind: "dashboard", sessionHash: digest(raw) },
        req.body.domain_id,
        { certificate: req.body.certificate, privateKey: req.body.private_key },
        httpsRoot,
        caddy,
        process.env.CERTIFICATE_TEST_CA,
      );
      return res.redirect("/certificates");
    } catch {
      return res.status(400).send("Certificate could not be installed");
    }
  }
  @Get("admin") async admin(@Req() req: Request, @Res() res: Response) {
    const account = await dashboardAccount(req);
    if (
      !account ||
      account.status !== "Active" ||
      account.role !== "super_admin"
    )
      return res.status(403).send("Forbidden");
    const accounts = await db.query(
      "SELECT id::text,email,status FROM accounts ORDER BY id",
    );
    const domains = await db.query(
      "SELECT id::text,hostname,state,account_id::text FROM domains WHERE state <> 'Removed' ORDER BY id",
    );
    const history = await db.query(
      "SELECT occurred_at, 'account' AS kind, account_id::text AS target, previous_state, new_state, actor, source FROM account_history WHERE source='super_admin' UNION ALL SELECT occurred_at, 'domain', domain_id::text, previous_state, new_state, actor, source FROM domain_history WHERE source='super_admin' ORDER BY occurred_at DESC LIMIT 100",
    );
    const settingHistory = await db.query(
      "SELECT previous_value,new_value,occurred_at,actor_account_id,source FROM product_setting_history ORDER BY id DESC LIMIT 100",
    );
    const rows = await Promise.all(
      accounts.map(async (a: any) => {
        const usage = await accountUsage(db, a.id);
        return `<li>${esc(a.id)} ${esc(a.email)}: ${esc(a.status)}; platform domains ${esc(usage.platform_domains)}, custom domains ${esc(usage.custom_domains)}, custom subdomains ${esc(usage.custom_subdomains)}, retained versions ${esc(usage.retained_versions)}, recorded content bytes ${esc(usage.recorded_content_bytes)} <form method="post" action="/admin/accounts/${esc(a.id)}"><button name="state" value="${a.status === "Active" ? "Inactive" : "Active"}">${a.status === "Active" ? "Deactivate" : "Activate"}</button></form></li>`;
      }),
    );
    res.set("Cache-Control", "no-store");
    return res.send(
      layout(
        "Administration",
        `<p>Default allowance: ${settings.value === null ? "Unavailable" : esc(settings.value)}</p><form method="post" action="/admin/allowance"><label>Default allowance <input name="allowance" type="number" min="0" max="2147483647" required></label><button>Save</button></form><h2>Allowance history</h2><ul>${settingHistory.map((h: any) => `<li>${esc(h.occurred_at)} ${esc(h.previous_value)} → ${esc(h.new_value)}; actor ${esc(h.actor_account_id)}, source ${esc(h.source)}</li>`).join("")}</ul><p>Recorded content bytes include ready uploads and sealed artifact files; they are not physical disk occupancy.</p><ul>${rows.join("")}</ul><ul>${domains.map((d: any) => `<li>${esc(d.hostname)} (${esc(d.account_id)}): ${esc(d.state)} <form method="post" action="/admin/domains/${esc(d.id)}"><button name="state" value="${d.state === "Active" ? "Inactive" : "Active"}">${d.state === "Active" ? "Deactivate" : "Activate"}</button></form></li>`).join("")}</ul><h2>Administrative history</h2><ul>${history.map((h: any) => `<li>${esc(h.occurred_at)} ${esc(h.kind)} ${esc(h.target)}: ${esc(h.previous_state)} → ${esc(h.new_state)}; actor ${esc(h.actor)}, source ${esc(h.source)}</li>`).join("")}</ul>`,
      ),
    );
  }
  @Post("admin/allowance") async allowance(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req),
      value = req.body.allowance;
    if (!raw || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(403).send("Forbidden");
    if (
      typeof value !== "string" ||
      !/^(0|[1-9][0-9]*)$/.test(value) ||
      Number(value) > 2147483647
    )
      return res.status(400).send("Invalid allowance");
    try {
      await changeAllowance(db, digest(raw), Number(value));
      return res.redirect("/admin");
    } catch (error) {
      if (error instanceof SubdomainError)
        return res.status(403).send("Forbidden");
      return res.status(500).send("Unable to save allowance");
    }
  }
  @Post("admin/:kind/:id") async adminChange(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req),
      state = req.body.state,
      id = String(req.params.id);
    if (
      !raw ||
      !/^[a-f0-9]{64}$/.test(raw) ||
      !["Active", "Inactive"].includes(state)
    )
      return res.status(403).send("Forbidden");
    try {
      if (req.params.kind === "accounts")
        await changeAccountStatus(db, digest(raw), id, state);
      else if (req.params.kind === "domains")
        await changeDomainStatus(
          db,
          { kind: "super_admin", sessionHash: digest(raw) },
          id,
          state,
        );
      else return res.status(404).send("Not found");
      return res.redirect("/admin");
    } catch (error) {
      if (!(error instanceof SubdomainError)) throw error;
      return res.status(403).send("Forbidden");
    }
  }
  @Post("domains/:id") async domainChange(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req),
      state = req.body.state;
    if (
      !raw ||
      !/^[a-f0-9]{64}$/.test(raw) ||
      !["Inactive", "Removed"].includes(state)
    )
      return res.status(403).send("Forbidden");
    try {
      await changeDomainStatus(
        db,
        { kind: "dashboard", sessionHash: digest(raw) },
        String(req.params.id),
        state,
      );
      return res.redirect("/dashboard");
    } catch (error) {
      try {
        const account = await dashboardAccount(req);
        if (account && /^[1-9][0-9]{0,18}$/.test(String(req.params.id)))
          await observeDashboard(
            account.id,
            "domain_change",
            error instanceof SubdomainError ? "denied" : "failed",
          );
      } catch {
        console.error("Customer activity observation failed");
      }
      if (!(error instanceof SubdomainError)) throw error;
      return res.status(403).send("Forbidden");
    }
  }
  @Get() home(@Res() res: Response) {
    res.send(
      layout(
        "Welcome",
        '<a href="/register">Register</a> <a href="/signin">Sign in</a>',
      ),
    );
  }
  @Get("register") registerForm(@Res() res: Response) {
    res.send(
      layout(
        "Register",
        `<form method="post"><label>Email <input name="email" type="email" required></label><label>Password <input name="password" type="password" minlength="12" required></label>${policies.map((p) => `<section><h2>${esc(p.name)} (${esc(p.version)})</h2><p>${esc(p.text)}</p><label><input type="checkbox" name="${p.name}" value="${esc(p.version)}" required> I accept</label></section>`).join("")}<button>Register</button></form>`,
      ),
    );
  }
  @Post("register") async register(@Req() req: Request, @Res() res: Response) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    let ip: string;
    try {
      ip = clientIp(req);
    } catch {
      return res.status(403).send("Untrusted proxy");
    }
    const { email, password } = req.body;
    if (
      typeof email !== "string" ||
      !validMailbox(email) ||
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 256 ||
      policies.some((p) => req.body[p.name] !== p.version)
    )
      return res.status(400).send("Invalid registration or missing consent");
    const raw = token();
    try {
      await db.transaction(async (manager) => {
        const [account] = await manager.query(
          "INSERT INTO accounts(email,password_hash,registration_ip,verification_hash,verification_expires_at,verification_recipient) VALUES ($1,$2,$3,$4,now()+interval '24 hours',$5) RETURNING id",
          [email.toLowerCase(), passwordHash(password), ip, digest(raw), email],
        );
        for (const p of policies)
          await manager.query(
            "INSERT INTO policy_consents(account_id,policy,version,policy_text,accepted_at) VALUES ($1,$2,$3,$4,now())",
            [account.id, p.name, p.version, p.text],
          );
        await manager.query(
          "INSERT INTO account_history(account_id,previous_state,new_state,actor,source) VALUES ($1,NULL,'Active','customer','dashboard')",
          [account.id],
        );
      });
    } catch {
      return res.status(400).send("Unable to register");
    }
    try {
      await transport.sendMail({
        from: sender,
        to: email,
        subject: "Verify your email",
        text: `Verify your email: ${origin.origin}/verify?token=${raw}`,
      });
    } catch {
      return res
        .status(503)
        .send(
          "Email delivery failed. Use the verification resend form to retry.",
        );
    }
    return res.send("Check your email for the verification link.");
  }
  @Get("verify") async verify(@Req() req: Request, @Res() res: Response) {
    const raw = req.query.token;
    if (typeof raw !== "string" || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(400).send("Invalid verification link");
    const rows = await db.transaction(async (manager) => {
      const [candidate] = await manager.query(
        "SELECT id FROM accounts WHERE verification_hash=$1 AND verified_at IS NULL",
        [digest(raw)],
      );
      if (!candidate) return [];
      const [account] = await manager.query(
        "SELECT id FROM accounts WHERE id=$1 FOR UPDATE",
        [candidate.id],
      );
      if (!account) return [];
      const updated = await manager.query(
        "WITH changed AS (UPDATE accounts SET verified_at=clock_timestamp(), recovery_recipient=verification_recipient, verification_recipient=NULL, verification_hash=NULL, verification_expires_at=NULL WHERE id=$1 AND verification_hash=$2 AND verification_expires_at>clock_timestamp() AND verified_at IS NULL RETURNING id) SELECT id FROM changed",
        [account.id, digest(raw)],
      );
      if (updated.length)
        await manager.query(
          "INSERT INTO account_history(account_id,previous_state,new_state,actor,source) VALUES ($1,'Unverified','Verified','customer','dashboard')",
          [account.id],
        );
      return updated;
    });
    return res
      .status(rows.length ? 200 : 400)
      .send(
        rows.length
          ? "Email verified. You can sign in."
          : "Invalid or expired verification link",
      );
  }
  @Get("resend") resendForm(@Res() res: Response) {
    return res.send(
      layout(
        "Resend verification",
        '<form method="post"><label>Email <input name="email" type="email" required></label><label>Password <input name="password" type="password" required></label><button>Resend</button></form>',
      ),
    );
  }
  @Post("resend") async resend(@Req() req: Request, @Res() res: Response) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const { email, password } = req.body;
    const message =
      "If the credentials match an unverified account, a verification email will be sent.";
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !validMailbox(email) ||
      password.length > 256
    )
      return res.send(message);
    const [account] = await db.query(
      "SELECT id, password_hash, verified_at FROM accounts WHERE email=$1",
      [email.toLowerCase()],
    );
    if (
      account &&
      !account.verified_at &&
      passwordMatches(password, account.password_hash)
    ) {
      const raw = token();
      const rows = await db.query(
        "WITH changed AS (UPDATE accounts SET verification_hash=$1, verification_expires_at=clock_timestamp()+interval '24 hours', verification_recipient=$3 WHERE id=$2 AND verified_at IS NULL AND password_hash=$4 RETURNING id) SELECT id FROM changed",
        [digest(raw), account.id, email, account.password_hash],
      );
      if (rows.length) {
        try {
          await transport.sendMail({
            from: sender,
            to: email,
            subject: "Verify your email",
            text: `Verify your email: ${origin.origin}/verify?token=${raw}`,
          });
        } catch {
          /* A subsequent resend can retry. */
        }
      }
    }
    return res.send(message);
  }
  @Get("signin") signinForm(@Res() res: Response) {
    res.send(
      layout(
        "Sign in",
        '<form method="post"><label>Email <input name="email" type="email" required></label><label>Password <input name="password" type="password" required></label><button>Sign in</button></form><a href="/resend">Resend verification</a> <a href="/recovery">Forgot password?</a>',
      ),
    );
  }
  @Post("signin") async signin(@Req() req: Request, @Res() res: Response) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const { email, password } = req.body;
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      password.length > 256
    )
      return res.status(400).send("Invalid credentials");
    const [account] = await db.query("SELECT * FROM accounts WHERE email=$1", [
      email.toLowerCase(),
    ]);
    if (
      !account ||
      !passwordMatches(password, account.password_hash) ||
      !account.verified_at
    )
      return res.status(401).send("Invalid credentials or unverified email");
    const raw = token();
    const created = await db.transaction(async (manager) => {
      const [locked] = await manager.query(
        "SELECT password_hash,verified_at FROM accounts WHERE id=$1 FOR UPDATE",
        [account.id],
      );
      if (
        !locked ||
        !locked.verified_at ||
        locked.password_hash !== account.password_hash
      )
        return false;
      await manager.query(
        "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES ($1,$2,clock_timestamp()+interval '8 hours')",
        [digest(raw), account.id],
      );
      await manager.query(
        "INSERT INTO customer_activity_observations(account_id,action,source,outcome) VALUES ($1,'signin','dashboard','success')",
        [account.id],
      );
      return true;
    });
    if (!created)
      return res.status(401).send("Invalid credentials or unverified email");
    res.cookie("__Host-session", raw, {
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: 28800000,
    });
    return res.redirect("/dashboard");
  }
  @Get("recovery/enroll") async enrollForm(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    const account = await dashboardAccount(req);
    if (!account) return res.status(401).send("Sign in required");
    if (account.recovery_recipient !== null) return res.redirect("/dashboard");
    return res.send(
      layout(
        "Verify recovery mailbox",
        '<form method="post"><label>Email <input type="email" name="email" required></label><label>Current password <input type="password" name="password" required></label><button>Send verification</button></form>',
      ),
    );
  }
  @Post("recovery/enroll") async enroll(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const rawSession = cookie(req);
    const { email, password } = req.body;
    if (
      !rawSession ||
      !/^[a-f0-9]{64}$/.test(rawSession) ||
      typeof email !== "string" ||
      !validMailbox(email) ||
      typeof password !== "string" ||
      password.length > 256
    )
      return res.status(403).send("Forbidden");
    const result = await recovery.enroll(digest(rawSession), email, password);
    if (result === "forbidden") return res.status(403).send("Forbidden");
    if (result === "delivery-failed")
      return res.status(503).send("Email delivery failed. Please retry.");
    return res.send("Check your email to confirm your recovery mailbox.");
  }
  @Get("recovery/confirm") confirmEnrollmentForm(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    const raw = req.query.token;
    if (typeof raw !== "string" || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(400).send("Invalid verification link");
    return res.send(
      layout(
        "Confirm recovery mailbox",
        `<form method="post"><input type="hidden" name="token" value="${esc(raw)}"><button>Confirm mailbox</button></form>`,
      ),
    );
  }
  @Post("recovery/confirm") async confirmEnrollment(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = req.body.token;
    if (typeof raw !== "string" || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(400).send("Invalid verification link");
    const confirmed = await recovery.confirmEnrollment(raw);
    return confirmed
      ? res.send("Recovery mailbox confirmed.")
      : res.status(400).send("Invalid or expired verification link");
  }
  @Get("recovery") recoveryForm(@Res() res: Response) {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    return res.send(
      layout(
        "Recover password",
        '<form method="post"><label>Email <input name="email" type="email" required></label><button>Send recovery link</button></form>',
      ),
    );
  }
  @Post("recovery") recovery(@Req() req: Request, @Res() res: Response) {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    res.send("If the account is eligible, a recovery link will be sent.");
    recovery.schedule(req.body.email);
  }
  @Get("reset") resetForm(@Req() req: Request, @Res() res: Response) {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    const raw = req.query.token;
    if (typeof raw !== "string" || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(400).send("Invalid recovery link");
    return res.send(
      layout(
        "Reset password",
        `<form method="post" action="/reset"><input type="hidden" name="token" value="${esc(raw)}"><label>New password <input name="password" type="password" minlength="12" maxlength="256" required></label><button>Reset password</button></form>`,
      ),
    );
  }
  @Post("reset") async reset(@Req() req: Request, @Res() res: Response) {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const { token: raw, password } = req.body;
    if (
      typeof raw !== "string" ||
      !/^[a-f0-9]{64}$/.test(raw) ||
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 256
    )
      return res.status(400).send("Invalid recovery link or password");
    const changed = await recovery.redeem(raw, password);
    return changed
      ? res.send("Password changed. You can sign in.")
      : res.status(400).send("Invalid or expired recovery link");
  }
  @Get("credentials") async credentials(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const account = await dashboardAccount(req);
    if (!account) return res.status(401).send("Sign in required");
    const items = await db.query(
      "SELECT id,state,created_at FROM mcp_credentials WHERE account_id=$1 ORDER BY id",
      [account.id],
    );
    const controls =
      account.status === "Active"
        ? '<form method="post" action="/credentials/issue"><button>Issue token</button></form>'
        : "";
    const rows = items
      .map(
        (item: { id: string; state: string }) =>
          `<li>Token ${esc(item.id)}: ${esc(item.state)} ${account.status === "Active" && item.state !== "Revoked" ? `<form method="post" action="/credentials/${esc(item.id)}/${item.state === "Pending" ? "activate" : "revoke"}"><button>${item.state === "Pending" ? "Activate" : "Revoke"}</button></form>${item.state === "Pending" ? `<form method="post" action="/credentials/${esc(item.id)}/revoke"><button>Revoke</button></form>` : ""}` : ""}</li>`,
      )
      .join("");
    return res.send(
      layout(
        "MCP credentials",
        `<p>Connect using Streamable HTTP at ${esc(origin.origin)}/mcp and an Authorization: Bearer token header. Configure this URL and header in your MCP client.</p>${controls}<ul>${rows}</ul>`,
      ),
    );
  }
  @Post("credentials/issue") async issue(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const account = await dashboardAccount(req);
    if (!account || account.status !== "Active")
      return res.status(403).send("Forbidden");
    const raw = token();
    const id = await db.transaction(async (manager) => {
      const [active] = await manager.query(
        "SELECT id FROM accounts WHERE id=$1 AND verified_at IS NOT NULL AND status='Active' FOR UPDATE",
        [account.id],
      );
      if (!active) return undefined;
      const [session] = await manager.query(
        "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
        [digest(cookie(req)!), account.id],
      );
      if (!session) return undefined;
      const [credential] = await manager.query(
        "INSERT INTO mcp_credentials(account_id,token_hash,state) VALUES ($1,$2,'Pending') RETURNING id",
        [account.id, digest(raw)],
      );
      await manager.query(
        "INSERT INTO credential_history(credential_id,previous_state,new_state,actor,source) VALUES ($1,NULL,'Pending','customer','dashboard')",
        [credential.id],
      );
      return credential.id;
    });
    if (!id) {
      await observeDashboard(account.id, "credential_issue", "denied");
      return res.status(403).send("Forbidden");
    }
    res.set("Cache-Control", "no-store");
    return res.send(
      layout(
        "Token issued",
        `<p>Copy this token now; it will not be shown again.</p><code>${raw}</code><p>Token ${esc(id)} is pending. Activate it on the credentials page.</p><a href="/credentials">Credentials</a>`,
      ),
    );
  }
  @Post("credentials/:id/:action") async transition(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const account = await dashboardAccount(req);
    const { id, action } = req.params;
    if (
      !account ||
      account.status !== "Active" ||
      typeof id !== "string" ||
      typeof action !== "string" ||
      !/^[1-9][0-9]{0,18}$/.test(id) ||
      !["activate", "revoke"].includes(action)
    ) {
      if (account && (action === "activate" || action === "revoke"))
        await observeDashboard(
          account.id,
          action === "activate" ? "credential_activate" : "credential_revoke",
          "denied",
        );
      return res.status(403).send("Forbidden");
    }
    const changed = await db.transaction(async (manager) => {
      const [active] = await manager.query(
        "SELECT id FROM accounts WHERE id=$1 AND verified_at IS NOT NULL AND status='Active' FOR UPDATE",
        [account.id],
      );
      if (!active) return false;
      const [session] = await manager.query(
        "SELECT account_id FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>clock_timestamp() FOR UPDATE",
        [digest(cookie(req)!), account.id],
      );
      if (!session) return false;
      const [credential] = await manager.query(
        "SELECT state FROM mcp_credentials WHERE id::text=$1 AND account_id=$2 FOR UPDATE",
        [id, account.id],
      );
      if (
        !credential ||
        credential.state === "Revoked" ||
        (action === "activate" && credential.state !== "Pending")
      )
        return false;
      const next = action === "activate" ? "Active" : "Revoked";
      await manager.query(
        "UPDATE mcp_credentials SET state=$1 WHERE id::text=$2",
        [next, id],
      );
      await manager.query(
        "INSERT INTO credential_history(credential_id,previous_state,new_state,actor,source) VALUES ($1,$2,$3,'customer','dashboard')",
        [id, credential.state, next],
      );
      return true;
    });
    if (!changed) {
      await observeDashboard(
        account.id,
        action === "activate" ? "credential_activate" : "credential_revoke",
        "denied",
      );
      return res.status(403).send("Forbidden");
    }
    return res.redirect("/credentials");
  }
  @Get("purchases") async purchases(@Req() req: Request, @Res() res: Response) {
    const account = await dashboardAccount(req);
    if (!account || account.status !== "Active")
      return res.status(403).send("Forbidden");
    const sites = await db.query(
      "SELECT id::text,name FROM sites WHERE account_id=$1 ORDER BY id",
      [account.id],
    );
    const rows = await db.query(
      "SELECT id::text,hostname,state,routing_state FROM domain_purchases WHERE account_id=$1 ORDER BY id",
      [account.id],
    );
    return res.send(
      layout(
        "Purchase domain",
        `<form method="post" action="/purchases/quote"><label>Site <select name="site_id">${sites.map((s: any) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></label><label>Domain <input name="hostname" required></label><button>Get quote</button></form><ul>${rows.map((p: any) => `<li>${esc(p.hostname)}: ${esc(p.state)}, routing ${esc(p.routing_state)}</li>`).join("")}</ul>`,
      ),
    );
  }
  @Post("purchases/:action") async purchaseAction(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req);
    if (!raw || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(403).send("Forbidden");
    const auth = { kind: "dashboard" as const, sessionHash: digest(raw) };
    try {
      if (req.params.action === "quote") {
        const quote = await quotePurchase(
          db,
          auth,
          req.body.site_id,
          req.body.hostname,
        );
        return res.send(
          layout(
            "Confirm purchase",
            `<p>${esc(quote.hostname)}: ${esc(quote.priceMinor)} minor units ${esc(quote.currency)}; one year; automatic renewal off.</p><form method="post" action="/purchases/confirm"><input type="hidden" name="quote_id" value="${esc(quote.id)}"><input type="hidden" name="request_key" value="${randomBytes(16).toString("hex")}">${["name", "email", "phone", "street", "city", "state", "postalCode", "countryCode"].map((x) => `<label>${esc(x)} <input name="${esc(x)}" required></label>`).join("")}<label><input type="checkbox" name="confirmed" value="yes" required> I confirm the quoted price, one-year term and no automatic renewal</label><button>Confirm purchase</button></form>`,
          ),
        );
      }
      if (req.params.action === "confirm") {
        const r = await confirmPurchase(db, auth, {
          quoteId: req.body.quote_id,
          requestKey: req.body.request_key,
          confirmed: req.body.confirmed === "yes",
          registrant: {
            name: req.body.name,
            email: req.body.email,
            phone: req.body.phone,
            street: req.body.street,
            city: req.body.city,
            state: req.body.state,
            postalCode: req.body.postalCode,
            countryCode: req.body.countryCode,
          },
        });
        return res.send(
          layout(
            "Purchase status",
            `<pre>${esc(JSON.stringify(r, null, 2))}</pre><a href="/purchases">Back</a>`,
          ),
        );
      }
      if (req.params.action === "status")
        return res.send(
          layout(
            "Purchase status",
            `<pre>${esc(JSON.stringify(await purchaseStatus(db, auth, req.body.purchase_id), null, 2))}</pre>`,
          ),
        );
      return res.status(404).send("Not found");
    } catch (error) {
      if (error instanceof SubdomainError)
        return res.status(400).send(esc(error.code));
      throw error;
    }
  }
  @Get("custom-domains") async customDomains(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const account = await dashboardAccount(req);
    if (!account || account.status !== "Active")
      return res.status(403).send("Forbidden");
    const sites = await db.query(
      "SELECT id::text,name FROM sites WHERE account_id=$1 ORDER BY id",
      [account.id],
    );
    const requests = await db.query(
      "SELECT id::text,hostname,state FROM custom_domain_requests WHERE account_id=$1 ORDER BY id",
      [account.id],
    );
    return res.send(
      layout(
        "Connect an existing domain",
        `<form method="post" action="/custom-domains/request"><label>Site <select name="site_id">${sites.map((site: any) => `<option value="${esc(site.id)}">${esc(site.name)}</option>`).join("")}</select></label><label>Hostname <input name="hostname" required></label><label>Type <select name="source"><option value="custom_domain">Domain</option><option value="custom_subdomain">Subdomain</option></select></label><label><input type="checkbox" name="wildcard_routing" value="yes"> Wildcard DNS routing</label><button>Request</button></form><ul>${requests.map((r: any) => `<li>${esc(r.hostname)}: ${esc(r.state)} <form method="post" action="/custom-domains/${esc(r.id)}/verify"><button>Show instructions / verify</button></form></li>`).join("")}</ul>`,
      ),
    );
  }
  @Post("custom-domains/:action") async customDomainRequest(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (req.params.action !== "request" || !sameOrigin(req))
      return res.status(403).send("Forbidden");
    const raw = cookie(req);
    if (!raw || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(403).send("Forbidden");
    try {
      const result = await createCustomDomainRequest(
        db,
        { kind: "dashboard", sessionHash: digest(raw) },
        {
          siteId: req.body.site_id,
          hostname: req.body.hostname,
          source: req.body.source,
          wildcardRouting: req.body.wildcard_routing === "yes",
        },
      );
      return res.send(
        layout(
          "DNS instructions",
          `<pre>${esc(JSON.stringify(result, null, 2))}</pre><a href="/custom-domains">Back</a>`,
        ),
      );
    } catch (error) {
      if (error instanceof SubdomainError)
        return res.status(400).send(esc(error.code));
      throw error;
    }
  }
  @Post("custom-domains/:id/verify") async customDomainVerify(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Forbidden");
    const raw = cookie(req);
    if (!raw || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(403).send("Forbidden");
    try {
      const result = await verifyCustomDomainRequest(
        db,
        { kind: "dashboard", sessionHash: digest(raw) },
        req.params.id as string,
      );
      return res.send(
        layout(
          "DNS instructions",
          `<pre>${esc(JSON.stringify(result, null, 2))}</pre><a href="/custom-domains">Back</a>`,
        ),
      );
    } catch (error) {
      if (error instanceof SubdomainError)
        return res.status(400).send(esc(error.code));
      throw error;
    }
  }
  @Get("subdomains") async subdomains(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const account = await dashboardAccount(req);
    if (!account || account.status !== "Active")
      return res.status(403).send("Forbidden");
    return res.send(layout("Subdomains", await subdomainForm(account.id)));
  }
  @Post("subdomains/:action") async subdomainAction(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req);
    if (!raw || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(403).send("Forbidden");
    const account = await dashboardAccount(req);
    if (!account || account.status !== "Active")
      return res.status(403).send("Forbidden");
    const auth = { kind: "dashboard" as const, sessionHash: digest(raw) };
    const siteId = req.body.site_id;
    if (
      siteId !== undefined &&
      (typeof siteId !== "string" ||
        (siteId !== "" && !/^[1-9][0-9]{0,18}$/.test(siteId)))
    )
      return res.status(400).send("Invalid site");
    try {
      const action = req.params.action;
      if (action === "suggest") {
        const suggestion = await suggestSubdomain(db, auth);
        await observeDashboard(account.id, "subdomain_suggest", "success");
        return res.send(
          layout(
            "Subdomains",
            `<p>Suggestion: ${esc(suggestion.hostname)}</p>${await subdomainForm(account.id, suggestion.label, siteId)}`,
          ),
        );
      }
      const label = req.body.label;
      if (typeof label !== "string")
        return res.status(400).send("Invalid name");
      if (action === "check") {
        const result = await checkSubdomainAvailability(db, auth, label);
        await observeDashboard(account.id, "subdomain_check", "success");
        return res.send(
          layout(
            "Subdomains",
            `<p>${esc(result.hostname)}: ${result.available ? "Available" : "Unavailable"}</p>${await subdomainForm(account.id, label, siteId)}`,
          ),
        );
      }
      if (action === "allocate") {
        const result = await allocateSubdomain(
          db,
          auth,
          label,
          siteId || undefined,
        );
        return res.send(
          layout(
            "Subdomains",
            `<p>Allocated ${esc(result.hostname)}</p>${await subdomainForm(account.id)}`,
          ),
        );
      }
      return res.status(404).send("Unknown action");
    } catch (error) {
      if (!(error instanceof SubdomainError)) throw error;
      if (["check", "suggest", "allocate"].includes(String(req.params.action)))
        await observeDashboard(
          account.id,
          `subdomain_${req.params.action}` as
            | "subdomain_check"
            | "subdomain_suggest"
            | "subdomain_allocate",
          "denied",
        );
      if (error.code === "forbidden") return res.status(403).send("Forbidden");
      return res
        .status(400)
        .send(
          layout(
            "Subdomains",
            `<p>${esc(error.code)}</p>${await subdomainForm(account.id)}`,
          ),
        );
    }
  }
  @Post("previews/issue") async previewIssue(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req);
    if (
      !raw ||
      !/^[a-f0-9]{64}$/.test(raw) ||
      typeof req.body.artifact_id !== "string"
    )
      return res.status(403).send("Forbidden");
    const account = await dashboardAccount(req);
    if (!account || account.status !== "Active")
      return res.status(403).send("Forbidden");
    const result = await issuePreview(db, digest(raw), req.body.artifact_id);
    if (!result) {
      await observeDashboard(account.id, "preview_issue", "denied");
      return res.status(403).send("Forbidden");
    }
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    return res.send(
      layout(
        "Preview",
        `<p>Preview ${esc(result.id)}</p><a rel="noreferrer" href="${esc(result.url)}">Open preview</a><form method="post" action="/previews/revoke"><input type="hidden" name="preview_id" value="${esc(result.id)}"><button>Revoke preview</button></form>`,
      ),
    );
  }
  @Post("previews/revoke") async previewRevoke(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req);
    if (
      !raw ||
      !/^[a-f0-9]{64}$/.test(raw) ||
      typeof req.body.preview_id !== "string" ||
      !(await revokePreview(db, digest(raw), req.body.preview_id))
    ) {
      const account = await dashboardAccount(req);
      if (account)
        await observeDashboard(account.id, "preview_revoke", "denied");
      return res.status(403).send("Forbidden");
    }
    return res.send("Preview revoked");
  }
  @Get("approvals/:id") async approval(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const account = await dashboardAccount(req);
    const id = req.params.id;
    if (
      !account ||
      account.status !== "Active" ||
      typeof id !== "string" ||
      !/^[1-9][0-9]{0,18}$/.test(id)
    )
      return res.status(403).send("Forbidden");
    const [approval] = await db.query(
      "SELECT p.*,s.name AS site_name FROM publication_approvals p JOIN sites s ON s.id=p.site_id AND s.account_id=p.account_id WHERE p.id::text=$1 AND p.account_id=$2",
      [id, account.id],
    );
    if (!approval) return res.status(404).send("Not found");
    const hosts = await db.query(
      "SELECT id::text,hostname FROM domains WHERE id::text = ANY($1::text[]) AND site_id=$2 ORDER BY id",
      [approval.domain_ids, approval.site_id],
    );
    const controls =
      approval.state === "Pending"
        ? `<form method="post" action="/approvals/${esc(id)}/decision"><button name="decision" value="Approved">Approve publication</button><button name="decision" value="Denied">Deny</button></form>`
        : "";
    res.set("Cache-Control", "no-store");
    res.set("Content-Security-Policy", "frame-ancestors 'none'");
    res.set("X-Frame-Options", "DENY");
    return res.send(
      layout(
        "Publication approval",
        `<p>Action: ${esc(approval.action)}</p><p>Site: ${esc(approval.site_name)} (${esc(approval.site_id)})</p><p>Target version: ${esc(approval.target_version_id ?? "New version")}</p><p>Artifact: ${esc(approval.artifact_id)}; digest: ${esc(approval.artifact_digest)}</p><p>Expires: ${esc(approval.expires_at)}; status: ${esc(approval.state)}</p><ul>${hosts.map((h: { id: string; hostname: string }) => `<li>${esc(h.hostname)} (${esc(h.id)})</li>`).join("")}</ul><form method="post" action="/approvals/${esc(id)}/preview"><button>Open protected preview</button></form>${controls}`,
      ),
    );
  }
  @Post("approvals/:id/preview") async approvalPreview(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req),
      id = req.params.id;
    if (
      !raw ||
      !/^[a-f0-9]{64}$/.test(raw) ||
      typeof id !== "string" ||
      !/^[1-9][0-9]{0,18}$/.test(id)
    )
      return res.status(403).send("Forbidden");
    const account = await dashboardAccount(req);
    if (!account || account.status !== "Active")
      return res.status(403).send("Forbidden");
    const [approval] = await db.query(
      "SELECT artifact_id FROM publication_approvals WHERE id::text=$1 AND account_id=$2",
      [id, account.id],
    );
    if (!approval) {
      await observeDashboard(account.id, "approval_preview", "denied");
      return res.status(404).send("Not found");
    }
    const preview = await issuePreview(
      db,
      digest(raw),
      String(approval.artifact_id),
    );
    if (!preview) {
      await observeDashboard(account.id, "approval_preview", "denied");
      return res.status(403).send("Forbidden");
    }
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    return res.send(
      layout(
        "Protected preview",
        `<a rel="noreferrer" href="${esc(preview.url)}">Open preview</a><p><a href="/approvals/${esc(id)}">Return to approval</a></p>`,
      ),
    );
  }
  @Post("approvals/:id/decision") async approvalDecision(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req),
      approvalId = req.params.id,
      decision = req.body.decision;
    if (
      !raw ||
      !/^[a-f0-9]{64}$/.test(raw) ||
      typeof approvalId !== "string" ||
      !/^[1-9][0-9]{0,18}$/.test(approvalId) ||
      !["Approved", "Denied"].includes(decision)
    )
      return res.status(403).send("Forbidden");
    const changed = await decidePublication(
      db,
      digest(raw),
      approvalId,
      decision,
    );
    if (!changed) {
      const account = await dashboardAccount(req);
      if (account)
        await observeDashboard(account.id, "approval_decision", "denied");
      return res.status(409).send("Approval unavailable");
    }
    return res.redirect(`/approvals/${approvalId}`);
  }
  @Get("sites/:id") async siteDetail(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const account = await dashboardAccount(req);
    if (!account) return res.status(401).send("Sign in required");
    const detail = await siteStatus(db, account.id, String(req.params.id));
    if (!detail) return res.status(404).send("Not found");
    res.set("Cache-Control", "no-store");
    const hosts = detail.hosts
      .map(
        (h: any) =>
          `<li>${esc(h.hostname)}: domain ${esc(h.state)}, publication ${esc(h.publication_state || "None")}${h.source !== "platform" ? `, certificate ${h.certificate_ready ? "Ready" : "Unavailable"}${h.certificate_source ? ` (${esc(h.certificate_source)}, valid ${esc(h.certificate_not_before)} to ${esc(h.certificate_not_after)})` : ""}` : ""}${h.live ? ` <a href="https://${esc(h.hostname)}/">Open live site</a>` : ""}${account.status === "Active" ? ` <form method="post" action="/domains/${esc(h.id)}">${h.state === "Active" ? '<button name="state" value="Inactive">Deactivate</button>' : ""}<button name="state" value="Removed">Remove</button></form>` : ""}</li>`,
      )
      .join("");
    const operations = detail.operations
      .map(
        (o: any) =>
          `<li>Scan ${esc(o.id)}: ${esc(o.state)}${o.artifact_id ? `; artifact ${esc(o.artifact_id)}` : ""}${o.state === "Ready" && o.artifact_id && account.status === "Active" && process.env.PREVIEW_BASE_DOMAIN ? ` <form method="post" action="/previews/issue"><input type="hidden" name="artifact_id" value="${esc(o.artifact_id)}"><button>Create preview</button></form>` : ""}</li>`,
      )
      .join("");
    const previews = detail.previews
      .map(
        (p: any) =>
          `<li>Preview ${esc(p.id)} for artifact ${esc(p.artifact_id)}: ${p.revoked_at ? "Revoked" : new Date(p.expires_at).getTime() <= Date.now() ? "Expired" : "Active"}; expires ${esc(p.expires_at)}</li>`,
      )
      .join("");
    const versions = detail.versions
      .map(
        (v: any) =>
          `<li>Version ${esc(v.id)}; artifact ${esc(v.artifact_id)}${v.id === detail.site.current_version_id ? " (selected)" : ""}; ${esc(v.created_at)}${account.status === "Active" ? ` <form method="post" action="/sites/${esc(detail.site.id)}/versions/${esc(v.id)}/remove"><button>Remove version</button></form>` : ""}</li>`,
      )
      .join("");
    const history = detail.history
      .map(
        (h: any) =>
          `<li>${esc(h.occurred_at)}: ${esc(h.kind)} ${esc(h.subject)} — ${esc(h.outcome)}</li>`,
      )
      .join("");
    return res.send(
      layout(
        `Site: ${detail.site.name}`,
        `<p><a href="/dashboard">Dashboard</a></p><h2>Hosts</h2><ul>${hosts}</ul><h2>Scans and artifacts</h2><ul>${operations}</ul><h2>Previews</h2><ul>${previews}</ul><h2>Versions</h2><ul>${versions}</ul><h2>History</h2><ul>${history}</ul>`,
      ),
    );
  }
  @Post("sites/:siteId/versions/:versionId/remove") async removeSiteVersion(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req),
      siteId = String(req.params.siteId),
      versionId = String(req.params.versionId);
    if (!raw || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(403).send("Forbidden");
    try {
      await removeVersion(
        db,
        { kind: "dashboard", sessionHash: digest(raw) },
        siteId,
        versionId,
      );
      return res.redirect(`/sites/${siteId}`);
    } catch (error) {
      if (!(error instanceof PublicationError)) throw error;
      const account = await dashboardAccount(req);
      if (account)
        await observeDashboard(account.id, "version_remove", "denied");
      return res
        .status(error.code === "protected" ? 409 : 403)
        .send(error.code);
    }
  }
  @Post("publications/:id/offline") async publicationOffline(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!sameOrigin(req)) return res.status(403).send("Invalid origin");
    const raw = cookie(req),
      domainId = req.params.id;
    if (
      !raw ||
      !/^[a-f0-9]{64}$/.test(raw) ||
      typeof domainId !== "string" ||
      !(await offlinePublication(db, digest(raw), domainId))
    ) {
      const account = await dashboardAccount(req);
      if (account)
        await observeDashboard(account.id, "publication_offline", "denied");
      return res.status(403).send("Forbidden");
    }
    return res.redirect("/dashboard");
  }
  @Get("activity") async activity(@Req() req: Request, @Res() res: Response) {
    res.set("Cache-Control", "private, no-store");
    const account = await dashboardAccount(req);
    if (!account) return res.status(401).send("Sign in required");
    if (req.query.cursor !== undefined && typeof req.query.cursor !== "string")
      return res.status(400).send("Invalid cursor");
    let page;
    try {
      page = await activityPage(
        db,
        account.id,
        req.query.cursor as string | undefined,
      );
    } catch (error) {
      if (error instanceof Error && error.message === "Invalid cursor")
        return res.status(400).send("Invalid cursor");
      throw error;
    }
    const entries = page.items
      .map(
        (item: {
          time: string;
          action: string;
          source: string;
          outcome: string;
          resource_type: string | null;
          resource_id: string | null;
        }) =>
          `<li><time>${esc(item.time)}</time> ${esc(item.source)}: ${esc(item.action)} — ${esc(item.outcome)}${item.resource_type && item.resource_id ? ` (${esc(item.resource_type)} ${esc(item.resource_id)})` : ""}</li>`,
      )
      .join("");
    return res.send(
      layout(
        "Activity",
        `<p><a href="/dashboard">Dashboard</a></p><ul>${entries}</ul>${page.next ? `<a href="/activity?cursor=${encodeURIComponent(page.next)}">Older activity</a>` : ""}`,
      ),
    );
  }
  @Get("dashboard") async dashboard(@Req() req: Request, @Res() res: Response) {
    const raw = cookie(req);
    if (!raw || !/^[a-f0-9]{64}$/.test(raw))
      return res.status(401).send("Sign in required");
    const [account] = await db.query(
      "SELECT a.id,a.status,a.role,a.recovery_recipient FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND a.verified_at IS NOT NULL",
      [digest(raw)],
    );
    if (!account) return res.status(401).send("Sign in required");
    const sites: { id: string; name: string }[] = await db.query(
      "SELECT id,name FROM sites WHERE account_id=$1 ORDER BY id",
      [account.id],
    );
    const siteLinks = sites
      .map(
        (site) =>
          `<li><a href="/sites/${esc(site.id)}">${esc(site.name)}</a></li>`,
      )
      .join("");
    const color = account.status === "Active" ? "green" : "red";
    const artifacts =
      account.status === "Active" && process.env.PREVIEW_BASE_DOMAIN
        ? await listPreviewArtifacts(db, digest(raw))
        : [];
    const previews = artifacts
      .map(
        (item) =>
          `<li>${esc(item.site_name)} (site ${esc(item.site_id)}, upload ${esc(item.operation_id)}) <form method="post" action="/previews/issue"><input type="hidden" name="artifact_id" value="${esc(item.artifact_id)}"><button>Create preview</button></form></li>`,
      )
      .join("");
    const publications = await db.query(
      "SELECT d.id,d.hostname FROM domains d JOIN publications p ON p.domain_id=d.id AND p.site_id=d.site_id JOIN sessions se ON se.account_id=d.account_id WHERE se.token_hash=$1 AND se.expires_at>now() AND p.state='Online' ORDER BY d.id",
      [digest(raw)],
    );
    const offlineControls = publications
      .map(
        (p: { id: string; hostname: string }) =>
          `<li>${esc(p.hostname)} <form method="post" action="/publications/${esc(p.id)}/offline"><button>Take offline</button></form></li>`,
      )
      .join("");
    return res.send(
      layout(
        "Dashboard",
        `<p>Account status: <span style="color:${color}">● ${esc(account.status)}</span></p>${account.role === "super_admin" && account.status === "Active" ? '<a href="/admin">Administration</a> ' : ""}<a href="/activity">Activity</a> <a href="/credentials">MCP credentials</a> ${account.recovery_recipient === null ? '<a href="/recovery/enroll">Verify recovery mailbox</a>' : ""}<h2>Sites</h2><ul>${siteLinks}</ul> ${account.status === "Active" ? '<a href="/subdomains">Subdomains</a> <a href="/custom-domains">Connect existing domain</a> <a href="/purchases">Purchase domain</a> <a href="/certificates">Custom HTTPS</a>' : ""}${offlineControls ? `<h2>Online publications</h2><ul>${offlineControls}</ul>` : ""}${previews ? `<h2>Ready uploads</h2><ul>${previews}</ul>` : ""}`,
      ),
    );
  }
}
@Module({ controllers: [HealthController, WebController] })
class AppModule {}
async function main() {
  await db.initialize();
  await checkStaticPilotCollisions(db);
  await settings.start();
  const permission = startTlsPermission(db);
  const preview = startPreviewServer(db);
  const live = startLiveServer(db);
  const app = await NestFactory.create(AppModule);
  app.use(require("express").urlencoded({ extended: false, limit: "300kb" }));
  await app.listen(
    Number(process.env.PORT || 3000),
    process.env.LISTEN_HOST || "127.0.0.1",
  );
  let pendingReconciliation: Promise<boolean> | undefined;
  const reconciliation = setInterval(() => {
    if (!httpsRoot || !caddy || pendingReconciliation) return;
    pendingReconciliation = reconcileCertificateInstalls(db, httpsRoot, caddy)
      .then(
        () => true,
        () => false,
      )
      .finally(() => {
        pendingReconciliation = undefined;
      });
  }, 5000);
  const reconciled = await new Promise<boolean | undefined>((resolve) => {
    process.on("SIGTERM", () => {
      dashboardRequests.stopAccepting();
      clearInterval(reconciliation);
      resolve(pendingReconciliation);
    });
  });
  // Reconciliation still owns its database connection and local dependencies.
  if (reconciled === false) {
    console.error("HTTPS reconciliation failed during shutdown");
    process.exitCode = 1;
  }
  await dashboardRequests.drain();
  permission?.close();
  preview?.close();
  live?.close();
  await app.close();
  await settings.close();
  await db.destroy();
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
