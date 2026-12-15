import { EntitySchema } from "typeorm";
import type {
  AccountLanguage,
  AccountLinkPurpose,
} from "../domain/password-account.js";

export interface PasswordAccountRow {
  id: string;
  email: string;
  passwordHash: string;
  language: AccountLanguage;
  termsVersion: string;
  privacyVersion: string;
  acceptedAt: Date;
  verifiedAt: Date | null;
  sessionVersion: number;
}

export interface AccountLinkRow {
  accountId: string;
  purpose: AccountLinkPurpose;
  digest: string;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface AccountLinkDeliveryRow {
  id: string;
  accountId: string;
  purpose: AccountLinkPurpose;
  digest: string;
  sealedToken: string;
  createdAt: Date;
}

export const passwordAccount = new EntitySchema<PasswordAccountRow>({
  name: "PasswordAccount",
  tableName: "identity_account",
  columns: {
    id: { type: "uuid", primary: true },
    email: { type: "varchar", length: 254 },
    passwordHash: { name: "password_hash", type: "varchar" },
    language: { type: "varchar", length: 2 },
    termsVersion: { name: "terms_version", type: "varchar" },
    privacyVersion: { name: "privacy_version", type: "varchar" },
    acceptedAt: { name: "accepted_at", type: "timestamptz" },
    verifiedAt: { name: "verified_at", type: "timestamptz", nullable: true },
    sessionVersion: { name: "session_version", type: "integer" },
  },
  uniques: [{ name: "uq_identity_account_email", columns: ["email"] }],
});

export const accountLink = new EntitySchema<AccountLinkRow>({
  name: "AccountLink",
  tableName: "identity_link",
  columns: {
    accountId: { name: "account_id", type: "uuid", primary: true },
    purpose: { type: "varchar", primary: true },
    digest: { type: "varchar", length: 64 },
    expiresAt: { name: "expires_at", type: "timestamptz" },
    consumedAt: { name: "consumed_at", type: "timestamptz", nullable: true },
  },
  uniques: [{ name: "uq_identity_link_digest", columns: ["digest"] }],
});

export const accountLinkDelivery = new EntitySchema<AccountLinkDeliveryRow>({
  name: "AccountLinkDelivery",
  tableName: "identity_link_delivery",
  columns: {
    id: { type: "uuid", primary: true },
    accountId: { name: "account_id", type: "uuid" },
    purpose: { type: "varchar" },
    digest: { type: "varchar", length: 64 },
    sealedToken: { name: "sealed_token", type: "varchar" },
    createdAt: { name: "created_at", type: "timestamptz" },
  },
});
