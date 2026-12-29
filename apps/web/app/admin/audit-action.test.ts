import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { maintenanceSurfaceSchema } from "@codomain/contracts/maintenance";
import { auditActionName, type AuditNames } from "./audit-action";

function names(language: "en" | "tr") {
  const file = new URL(
    `../../../../locales/${language}/admin.json`,
    import.meta.url,
  );
  const parsed: { audit: AuditNames } = JSON.parse(readFileSync(file, "utf8"));
  return parsed.audit;
}

// Every action code the server writes to the administrator audit log. Dynamic
// codes list each value of their variable part; the top-up and policy codes
// also carry a scope, owner, month and byte count that must never be shown.
const written = [
  "administrator.created",
  "administrator.disable",
  "administrator.enable",
  "administrator.delete",
  "announcement.create",
  "announcement.edit",
  "announcement.rollback",
  "announcement.schedule",
  "announcement.cancel",
  "bootstrap.issued",
  "bootstrap.claimed",
  "emergency.end-sessions",
  "emergency.revoke-mcp",
  "export.restriction.restrict",
  "export.restriction.lift",
  "account.suspension.suspend",
  "account.suspension.lift",
  "site.suspension.suspend",
  "site.suspension.lift",
  "limit.storage",
  "limit.sites-per-account",
  "limit.monthly-site-traffic-bytes",
  "login.email-otp",
  "login.recovery-code",
  "mail.delivery-policy",
  "mail.quota.resend",
  "mail.template.test",
  ...maintenanceSurfaceSchema.options.map(
    (surface) => `maintenance.${surface}`,
  ),
  "notifications.retention-updated",
  "recovery.load.verified",
  "recovery.switch.succeeded",
  "recovery.switch.failed",
  "restore.authorized",
  "restore.account.replaced",
  "setup.completed",
  "setup.verify-email",
  "smtp.replace",
  "support.challenge",
  "support.started",
  "support.ended",
  "support.expired",
  "support.inspected",
  "traffic.top-up.account:0b0c2a0e-1111-4222-8333-444455556666:2026-12:2000000000",
  "traffic.top-up.site:0b0c2a0e-1111-4222-8333-444455556666:2026-12:5",
  "traffic.policy.account:0b0c2a0e-1111-4222-8333-444455556666:2026-12",
];

describe("audit action texts", () => {
  for (const language of ["en", "tr"] as const) {
    it(`names every action the server writes in ${language}`, () => {
      const audit = names(language);
      const missing = written.filter(
        (code) => auditActionName(code, audit) === undefined,
      );
      expect(missing).toEqual([]);
    });
  }

  it("never leaks the owner or amount of a top-up into the name", () => {
    const code =
      "traffic.top-up.account:0b0c2a0e-1111-4222-8333-444455556666:2026-12:2000000000";
    const name = auditActionName(code, names("en"));
    expect(name).toBe("Traffic added");
  });

  it("leaves an unknown code unnamed", () => {
    expect(auditActionName("totally.new-action", names("en"))).toBeUndefined();
  });
});
