import { EntitySchema } from "typeorm";
import type { LoginOtp } from "../domain/login-otp.js";

export interface AdminSupportGrant {
  adminId: string;
  adminVersion: number;
  sessionDigest: string;
  accountId: string;
  reason: string;
  challengeId: string;
  codeDigest: string | null;
  otp: LoginOtp | null;
  expiresAt: Date;
  startedAt: Date | null;
}

export const adminSupportGrants = new EntitySchema<AdminSupportGrant>({
  name: "AdminSupportGrant",
  tableName: "identity_admin_support_grant",
  columns: {
    adminId: { name: "admin_id", type: "uuid", primary: true },
    adminVersion: { name: "admin_version", type: "integer" },
    sessionDigest: { name: "session_digest", type: "varchar", length: 64 },
    accountId: { name: "account_id", type: "uuid" },
    reason: { type: "varchar", length: 500 },
    challengeId: { name: "challenge_id", type: "uuid" },
    codeDigest: {
      name: "code_digest",
      type: "varchar",
      length: 64,
      nullable: true,
    },
    otp: { type: "jsonb", nullable: true },
    expiresAt: { name: "expires_at", type: "timestamptz" },
    startedAt: { name: "started_at", type: "timestamptz", nullable: true },
  },
  indices: [
    { name: "ix_identity_admin_support_expiry", columns: ["expiresAt"] },
  ],
});
