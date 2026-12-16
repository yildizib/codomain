import { EntitySchema } from "typeorm";
import type { AdminSetupDraft } from "../application/admin-setup.js";
import type { AdminLoginChallenge } from "../application/admin-access.js";
import type { AccountLanguage } from "../domain/password-account.js";

export const adminSetupId = 1;

export interface AdminSetupRow {
  id: number;
  tokenDigest: string | null;
  grantDigest: string | null;
  expiresAt: Date;
  completed: boolean;
  customerAccessOpen: boolean;
  draft: AdminSetupDraft | null;
}

export interface AdminAccountRow {
  id: string;
  email: string;
  language: AccountLanguage;
  passwordHash: string;
  verifiedAt: Date | null;
  disabledAt: Date | null;
  sessionVersion: number;
}

export interface AdminRecoveryCodeRow {
  digest: string;
  adminId: string;
}

export interface AdminLoginChallengeRow extends AdminLoginChallenge {
  expiresAt: Date;
}

export const adminSetup = new EntitySchema<AdminSetupRow>({
  name: "AdminSetup",
  tableName: "identity_admin_setup",
  columns: {
    id: { type: "integer", primary: true },
    tokenDigest: {
      name: "token_digest",
      type: "varchar",
      length: 64,
      nullable: true,
    },
    grantDigest: {
      name: "grant_digest",
      type: "varchar",
      length: 64,
      nullable: true,
    },
    expiresAt: { name: "expires_at", type: "timestamptz" },
    completed: { type: "boolean" },
    customerAccessOpen: { name: "customer_access_open", type: "boolean" },
    draft: { type: "jsonb", nullable: true },
  },
});

export const adminAccount = new EntitySchema<AdminAccountRow>({
  name: "AdminAccount",
  tableName: "identity_admin_account",
  columns: {
    id: { type: "uuid", primary: true },
    email: { type: "varchar", length: 254 },
    language: { type: "varchar", length: 2 },
    passwordHash: { name: "password_hash", type: "varchar" },
    verifiedAt: { name: "verified_at", type: "timestamptz", nullable: true },
    disabledAt: { name: "disabled_at", type: "timestamptz", nullable: true },
    sessionVersion: { name: "session_version", type: "integer", default: 0 },
  },
  uniques: [{ name: "uq_identity_admin_email", columns: ["email"] }],
});

export const adminRecoveryCode = new EntitySchema<AdminRecoveryCodeRow>({
  name: "AdminRecoveryCode",
  tableName: "identity_admin_recovery_code",
  columns: {
    digest: { type: "varchar", length: 64, primary: true },
    adminId: { name: "admin_id", type: "uuid" },
  },
});

export const adminLoginChallenge = new EntitySchema<AdminLoginChallengeRow>({
  name: "AdminLoginChallenge",
  tableName: "identity_admin_login_challenge",
  columns: {
    digest: { type: "varchar", length: 64, primary: true },
    adminId: { name: "admin_id", type: "uuid" },
    otp: { type: "jsonb" },
    adminVersion: { name: "admin_version", type: "integer", default: 0 },
    codeDigest: { name: "code_digest", type: "varchar", length: 64 },
    expiresAt: { name: "expires_at", type: "timestamptz" },
  },
  indices: [{ name: "ix_identity_admin_login_expiry", columns: ["expiresAt"] }],
});
